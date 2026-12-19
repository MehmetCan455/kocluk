<?php

declare(strict_types=1);

namespace Kocluk\Api\Tests\Integration;

use Kocluk\Api\Http\Request;
use Kocluk\Api\Tests\Support\ApiTestCase;
use Kocluk\Api\Tests\Support\TestDatabase;

final class GeminiLinkTest extends ApiTestCase
{
    private function token(array $fields): array
    {
        return $this->payload($this->app()->handle(Request::create('POST','/api/mcp/token',
            ['Content-Type'=>'application/x-www-form-urlencoded'],http_build_query($fields))));
    }

    private function rpc(string $token, string $name, array $args = []): array
    {
        return $this->payload($this->post('/mcp',['jsonrpc'=>'2.0','id'=>1,'method'=>'tools/call',
            'params'=>['name'=>$name,'arguments'=>(object)$args]],['Authorization'=>'Bearer '.$token]));
    }

    private function link(bool $canAdd, string $email): array
    {
        $account = $this->register(['email'=>$email]);
        $csrf = ['X-CSRF-Token'=>$this->csrf($account)];
        $jar = $this->jar($account);
        $callback = 'https://oauth-redirect.googleusercontent.com/r/test';
        $client = $this->payload($this->post('/api/mcp/register',[
            'redirect_uris'=>[$callback],'token_endpoint_auth_method'=>'client_secret_post']));
        $verifier = bin2hex(random_bytes(32));
        $q = ['client_id'=>$client['client_id'],'state'=>'special+/=&','response_type'=>'code',
            'redirect_uri'=>$callback,'code_challenge_method'=>'S256','resource'=>self::ORIGIN.'/mcp',
            'code_challenge'=>rtrim(strtr(base64_encode(hash('sha256',$verifier,true)),'+/','-_'),'=')];
        $start = $this->app()->handle(Request::create('GET','/api/mcp/authorize?'.http_build_query($q)));
        self::assertSame(302,$start->status());
        self::assertStringStartsWith(self::ORIGIN.'/#/gemini-bagla?', $start->header('Location'));
        self::assertSame(403,$this->post('/api/mcp/consent',$q,[],$jar)->status());
        self::assertSame(400,$this->post('/api/mcp/consent',['redirect_uri'=>$callback.'2']+$q,$csrf,$jar)->status());
        $ok = $this->post('/api/mcp/consent',$q+['allow'=>true,'canAdd'=>$canAdd],$csrf,$jar);
        parse_str(parse_url($this->payload($ok)['redirect'],PHP_URL_QUERY),$reply);
        self::assertSame($q['state'],$reply['state']);
        $credentials = ['client_id'=>$client['client_id'],'client_secret'=>$client['client_secret']];
        $exchange = $credentials+['grant_type'=>'authorization_code','code'=>$reply['code'],'redirect_uri'=>$callback,'code_verifier'=>$verifier];
        self::assertSame('invalid_grant',$this->token(['code_verifier'=>str_repeat('x',64)]+$exchange)['error']);
        $tokens = $this->token($exchange);
        self::assertSame('invalid_grant',$this->token($exchange)['error']);
        return [$tokens,$credentials,$csrf,$jar];
    }

    public function test_discovery_does_not_accept_cookie_or_arbitrary_redirect(): void
    {
        $r = $this->post('/mcp',['method'=>'initialize'],[],$this->jar($this->register()));
        self::assertSame(401,$r->status());
        self::assertStringContainsString('/.well-known/oauth-protected-resource/mcp',$r->header('WWW-Authenticate'));
        foreach (['oauth-protected-resource/mcp','oauth-authorization-server'] as $path) {
            self::assertSame(200,$this->app()->handle(Request::create('GET','/.well-known/'.$path))->status());
        }
        self::assertSame(400,$this->post('/api/mcp/register',['redirect_uris'=>['https://example.org/r/test']])->status());
        self::assertSame(400,$this->post('/api/mcp/register',['redirect_uris'=>['https://oauth-redirect.googleusercontent.com/r/..']])->status());
    }

    public function test_isolation_optional_task_sync_rotation_and_revocation(): void
    {
        [$tokens,$client,$csrf,$jar] = $this->link(true,'first@example.org');
        [$other] = $this->link(false,'second@example.org');
        $one = $tokens['access_token'];
        $two = $other['access_token'];
        $db = TestDatabase::database();
        $user = $this->userRow('first@example.org')['id'];
        $db->execute("INSERT INTO subjects (user_id,id,seed_key,exam,name,slug,icon,updated_at)
            VALUES (?, 'subject','ayt-fizik','AYT','Fizik','fizik','',NOW())",[$user]);
        $db->execute("INSERT INTO exams (user_id,id,type,name,date,note,created_at,updated_at)
            VALUES (?, 'exam','AYT','private','2026-12-19','private',NOW(),NOW())",[$user]);
        $db->execute("INSERT INTO exam_results (user_id,id,exam_id,subject_id,correct,wrong,blank,net,updated_at)
            VALUES (?, 'result','exam','subject',10,3,1,9.25,NOW())",[$user]);
        $summary = $this->rpc($one,'zirve_son_denemeler')['result']['content'][0]['text'];
        self::assertStringContainsString('ayt-fizik',$summary);
        self::assertStringNotContainsString('private',$summary);
        self::assertStringNotContainsString('ayt-fizik',$this->rpc($two,'zirve_son_denemeler')['result']['content'][0]['text']);
        $args = ['days'=>[['subject'=>'Fizik','date'=>'2027-01-05','task'=>'10 soru çöz']]];
        self::assertSame(-32602,$this->rpc($two,'zirve_gorev_ekle',$args)['error']['code']);
        self::assertSame(-32602,$this->rpc($two,'zirve_son_denemeler',['user_id'=>'other'])['error']['code']);
        $added = $this->rpc($one,'zirve_gorev_ekle',$args);
        self::assertStringContainsString('"added":1',$added['result']['content'][0]['text']);
        self::assertSame(3,$this->countRows('sync_changes'));
        array_unshift($args['days'],['subject'=>'Tarih','date'=>'2027-01-04','task'=>'Tekrar']);
        self::assertTrue($this->rpc($one,'zirve_gorev_ekle',$args)['result']['isError']);
        self::assertSame(1,$this->countRows('schedule_tasks'));
        $schedule = fn($token) => $this->rpc($token,'zirve_programim',['start'=>'2027-01-04'])['result']['content'][0]['text'];
        self::assertStringContainsString('Fizik',$schedule($one));
        self::assertStringNotContainsString('Fizik',$schedule($two));
        $req = $client+['grant_type'=>'refresh_token','refresh_token'=>$tokens['refresh_token']];
        $new = $this->token($req);
        self::assertSame('invalid_grant',$this->token($req)['error']);
        self::assertSame('unauthorized',$this->rpc($one,'zirve_son_denemeler')['error']);
        self::assertStringContainsString('Fizik',$schedule($new['access_token']));
        self::assertSame(200,$this->post('/api/mcp/disconnect',['all'=>true],$csrf,$jar)->status());
        self::assertSame('unauthorized',$this->rpc($new['access_token'],'zirve_son_denemeler')['error']);
    }
}
