<?php

declare(strict_types=1);

namespace Kocluk\Api;

use Kocluk\Api\Db\Database;
use Kocluk\Api\Http\Request;
use Kocluk\Api\Http\Response;
use Kocluk\Api\Support\Json;

/** One protected resource, one scope, Google, ChatGPT and Claude callback URLs only. No cookie authentication on /mcp. */
final class GeminiLink
{
    private const METHODS = ['client_secret_post', 'client_secret_basic', 'none'];
    private const SCOPE = 'zirve.study';

    public function __construct(private Database $db, private string $origin)
    {
        $this->origin = rtrim($origin, '/');
    }

    public static function metadata(Request $request, string $origin): Response
    {
        $url = rtrim($origin, '/');
        if ($request->path !== '/.well-known/oauth-authorization-server') {
            return Response::json(['resource' => "$url/mcp", 'authorization_servers' => [$url],
                'scopes_supported' => [self::SCOPE], 'bearer_methods_supported' => ['header']]);
        }
        return Response::json([
            'issuer' => $url, 'authorization_response_iss_parameter_supported'=>true, 'authorization_endpoint' => "$url/api/mcp/authorize",
            'registration_endpoint' => "$url/api/mcp/register", 'token_endpoint' => "$url/api/mcp/token",
            'revocation_endpoint' => "$url/api/mcp/revoke", 'scopes_supported' => [self::SCOPE],
            'response_types_supported' => ['code'], 'code_challenge_methods_supported' => ['S256'],
            'token_endpoint_auth_methods_supported' => self::METHODS,
            'grant_types_supported' => ['authorization_code','refresh_token'],
        ]);
    }

    private static function fail(string $error = 'invalid_request'): Response
    {
        return Response::json(['error' => $error], 400);
    }

    /** Exact callback allowlist. Anything else cannot register or receive a code. */
    private static function provider(string $uri): ?string
    {
        if (preg_match('~^https://chatgpt\.com/connector(?:_platform_oauth_redirect|/oauth/[A-Za-z0-9_-]{1,200})$~D', $uri)) return 'chatgpt';
        // Anthropic documents claude.ai and says the host may move to claude.com.
        if (preg_match('~^https://claude\.(?:ai|com)/api/mcp/auth_callback$~D', $uri)) return 'claude';
        if (preg_match('~^https://oauth-redirect(?:-sandbox|-test)?\.googleusercontent\.com/[ar]/[A-Za-z0-9_.:-]{1,400}$~D', $uri)
            && !in_array(basename($uri), ['.', '..'], true)) return 'gemini';
        return null;
    }

    public function register(Request $request): Response
    {
        $body = $request->json();
        $uris = $body['redirect_uris'] ?? null;
        $method = $body['token_endpoint_auth_method'] ?? 'client_secret_basic';
        if (!is_array($uris) || !array_is_list($uris) || !$uris || count($uris) > 8 ||
            !in_array($method, self::METHODS, true)) return self::fail('invalid_client_metadata');
        $provider = null;
        foreach ($uris as $uri) {
            if (!is_string($uri)) return self::fail('invalid_redirect_uri');
            $found = self::provider($uri);
            if ($found === null || ($provider !== null && $provider !== $found)) return self::fail('invalid_redirect_uri');
            $provider = $found;
        }
        $id = bin2hex(random_bytes(32));
        $secret = $method === 'none' ? null : bin2hex(random_bytes(32));
        $this->db->execute('INSERT INTO mcp_clients (id, redirects, auth_method, secret_hash) VALUES (?,?,?,?)',
            [$id,Json::encode($uris),$method,$secret === null ? null : hash('sha256',$secret)]);
        $out = ['client_id'=>$id, 'redirect_uris'=>$uris,'token_endpoint_auth_method'=>$method,
            'grant_types'=>['authorization_code','refresh_token'], 'response_types'=>['code'],'scope'=>self::SCOPE];
        if ($secret !== null) $out += ['client_secret'=>$secret, 'client_secret_expires_at'=>0];
        return Response::json($out, 201);
    }

    private function validRequest(array $q): bool
    {
        foreach (['client_id','redirect_uri','state','code_challenge'] as $key) {
            if (!is_string($q[$key] ?? null) || $q[$key] === '' || strlen($q[$key]) > 4096) return false;
        }
        if (($q['response_type'] ?? '') !== 'code' || ($q['code_challenge_method'] ?? '') !== 'S256'
            || !preg_match('/^[A-Za-z0-9_-]{43}$/D', $q['code_challenge'])
            || ($q['resource'] ?? $this->origin.'/mcp') !== $this->origin.'/mcp'
            || !in_array($q['scope'] ?? '', ['',self::SCOPE], true)) return false;
        $row = $this->db->fetchOne('SELECT redirects FROM mcp_clients WHERE id=?', [$q['client_id']]);
        return $row && in_array($q['redirect_uri'], Json::decode($row['redirects']), true);
    }

    public function authorize(Request $request): Response
    {
        $q = [];
        foreach (['response_type','client_id','redirect_uri','state','code_challenge','code_challenge_method','scope','resource'] as $key) {
            if ($request->query($key) !== null) $q[$key] = $request->query($key);
        }
        if (!$this->validRequest($q)) return self::fail();
        return Response::json([], 302, ['Location'=>$this->origin.'/#/gemini-bagla?'.http_build_query($q, '', '&', PHP_QUERY_RFC3986)]);
    }

    // Called exclusively behind App's session + CSRF guard. Revalidate browser input.
    public function consent(Request $request, string $user): Response
    {
        $q = $request->json();
        if (!$this->validRequest($q)) return self::fail();
        $params = ['state'=>$q['state'],'iss'=>$this->origin];
        if (($q['allow'] ?? null) === true) {
            // Existing 0/1 grants retain their exact permissions. Level 2 adds resource lookup.
            $level = ($q['canAdd'] ?? false) === true ? 1 : 0;
            if ($level === 1 && ($q['resources'] ?? false) === true) $level = 2;
            // Only a fresh, explicit consent can enable exam and progress writes.
            if ($level === 2 && ($q['studyActions'] ?? false) === true) $level = 3;
            // Level 4 adds moving, deleting and reopening tasks and the exam date. Older grants never gain it.
            if ($level === 3 && ($q['planEdits'] ?? false) === true) $level = 4;
            $params['code'] = bin2hex(random_bytes(32));
            $this->db->execute('DELETE FROM mcp_grants WHERE expires_at <= UTC_TIMESTAMP()');
            $this->db->execute('INSERT INTO mcp_grants
                (id,user_id,client_id,redirect_uri,challenge,can_add,code_hash,expires_at)
                VALUES (?,?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 2 MINUTE))',
                [bin2hex(random_bytes(32)), $user, $q['client_id'], $q['redirect_uri'], $q['code_challenge'],
                    $level, hash('sha256', $params['code'])]);
        } else {
            $params['error'] = 'access_denied';
        }
        return Response::json(['redirect'=>$q['redirect_uri'].'?'.http_build_query($params, '', '&', PHP_QUERY_RFC3986)]);
    }

    public function connection(string $user, bool $disconnect): Response
    {
        if ($disconnect) $this->db->execute('DELETE FROM mcp_grants WHERE user_id=?', [$user]);
        $info = $this->db->fetchOne("SELECT COUNT(*) AS n, MAX(can_add) AS can_add, MAX(redirect_uri LIKE 'https://chatgpt.com/%') AS chat,
            MAX(redirect_uri LIKE 'https://oauth-redirect%') AS google, MAX(redirect_uri LIKE 'https://claude.%') AS claude FROM mcp_grants
            WHERE user_id=? AND access_hash IS NOT NULL AND expires_at>UTC_TIMESTAMP()", [$user]);
        return Response::json(['connected'=>(bool)$info['n'], 'canAdd'=>(bool)$info['can_add'], 'resources'=>(int)$info['can_add']>=2,
            'studyActions'=>(int)$info['can_add']>=3, 'planEdits'=>(int)$info['can_add']>=4,
            'chatgpt'=>(bool)$info['chat'], 'gemini'=>(bool)$info['google'], 'claude'=>(bool)$info['claude']]);
    }

    public function exchange(Request $request): Response
    {
        if (!str_starts_with(strtolower($request->header('Content-Type') ?? ''), 'application/x-www-form-urlencoded')) {
            return self::fail();
        }
        parse_str($request->body(), $p);
        foreach ($p as $v) if (!is_string($v)) return self::fail();
        $header = $request->header('Authorization') ?? '';
        $method = isset($p['client_secret']) ? 'client_secret_post' : 'none';
        if (preg_match('/^Basic (.+)$/iD', $header, $matches)) {
            $pair = explode(':', (string)base64_decode($matches[1], true), 2);
            if (count($pair) !== 2 || isset($p['client_secret'])) return self::fail();
            [$p['client_id'], $p['client_secret']] = $pair;
            $method = 'client_secret_basic';
        }
        $client = $this->db->fetchOne('SELECT * FROM mcp_clients WHERE id=?', [$p['client_id'] ?? '']);
        if (!$client || $method !== $client['auth_method'] || ($method !== 'none' &&
            !hash_equals($client['secret_hash'], hash('sha256',$p['client_secret'])))) return self::fail('invalid_client');
        if ($request->path === '/api/mcp/revoke') {
            $hash = hash('sha256', $p['token'] ?? '');
            $this->db->execute('DELETE FROM mcp_grants WHERE client_id=? AND (access_hash=? OR refresh_hash=?)',
                [$client['id'],$hash,$hash]);
            return Response::json(['ok'=>true]);
        }
        $grant = $p['grant_type'] ?? '';
        if (!in_array($grant, ['authorization_code','refresh_token'], true)) return self::fail('unsupported_grant_type');
        if (($p['resource'] ?? $this->origin.'/mcp') !== $this->origin.'/mcp') return self::fail('invalid_target');
        if (!in_array($p['scope'] ?? '', ['',self::SCOPE], true)) return self::fail('invalid_scope');
        $code = $grant === 'authorization_code';
        $field = $code ? 'code_hash' : 'refresh_hash';
        $hash = hash('sha256', $p[$code ? 'code' : 'refresh_token'] ?? '');
        return $this->db->transaction(function () use ($p,$client,$code,$field,$hash) {
            $row = $this->db->fetchOne("SELECT * FROM mcp_grants WHERE client_id=? AND $field=?
                AND expires_at>UTC_TIMESTAMP() FOR UPDATE", [$client['id'],$hash]);
            if (!$row) return self::fail('invalid_grant');
            if ($code) {
                $verifier = $p['code_verifier'] ?? '';
                $challenge = rtrim(strtr(base64_encode(hash('sha256',$verifier,true)), '+/', '-_'), '=');
                if (!preg_match('/^[A-Za-z0-9._~-]{43,128}$/D',$verifier)
                    || !hash_equals($row['challenge'],$challenge) || $row['redirect_uri'] !== ($p['redirect_uri'] ?? '')) {
                    return self::fail('invalid_grant');
                }
            }
            $access = bin2hex(random_bytes(32));
            $refresh = bin2hex(random_bytes(32));
            $this->db->execute('UPDATE mcp_grants SET code_hash=NULL, access_hash=?, refresh_hash=?,
                access_until=DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR), expires_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 DAY)
                WHERE id=?', [hash('sha256',$access),hash('sha256',$refresh),$row['id']]);
            return Response::json(['access_token'=>$access,'refresh_token'=>$refresh,'token_type'=>'Bearer',
                'expires_in'=>3600,'scope'=>self::SCOPE], 200, ['Pragma'=>'no-cache']);
        });
    }

    public static function challenge(string $origin): Response
    {
        return Response::json(['error'=>'unauthorized'],401,[
            'WWW-Authenticate'=>'Bearer resource_metadata="'.rtrim($origin, '/').'/.well-known/oauth-protected-resource/mcp", scope="'.self::SCOPE.'"',
        ]);
    }

    public function serve(Request $request): Response
    {
        $header = $request->header('Authorization') ?? '';
        $row = null;
        if (preg_match('/^Bearer ([a-f0-9]{64})$/iD',$header,$m)) {
            $row = $this->db->fetchOne('SELECT g.user_id,g.can_add FROM mcp_grants g JOIN users u ON u.id=g.user_id
                WHERE u.deleted_at IS NULL AND g.access_hash=? AND g.access_until>UTC_TIMESTAMP()
                AND g.expires_at>UTC_TIMESTAMP()', [hash('sha256',$m[1])]);
        }
        if (!$row) return self::challenge($this->origin);
        // Discovery probes receive the same challenge as POST. We do not offer an SSE stream.
        if ($request->method !== 'POST') {
            return Response::json(['error'=>'method_not_allowed'], 405, ['Allow'=>'POST']);
        }
        return StudyMcp::handle($request,$this->origin,new StudyAccount($this->db,$row['user_id'],(bool)$row['can_add'],(int)$row['can_add']>=2,(int)$row['can_add']>=3,(int)$row['can_add']>=4));
    }
}
