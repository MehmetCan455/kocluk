<?php

declare(strict_types=1);

namespace Kocluk\Api;

use Kocluk\Api\Http\Request;
use Kocluk\Api\Http\Response;
use Kocluk\Api\Support\Json;

/** Stateless Streamable HTTP. Input is untrusted, even when called from a signed-in browser. */
final class StudyMcp
{
    private const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
    private const TRACKS = ['tyt', 'sayisal', 'ea', 'sozel'];

    public static function handle(Request $request, string $origin): Response
    {
        if (strtolower(trim(explode(';', $request->header('Content-Type') ?? '')[0])) !== 'application/json') {
            return Response::json(['error' => 'application/json required'], 415);
        }
        if (strlen($request->body()) > 32768) return Response::json(['error' => 'Too large'], 413);
        $version = $request->header('MCP-Protocol-Version');
        if ($version !== null && !in_array($version, self::VERSIONS, true)) {
            return Response::json(['error' => 'Unsupported protocol version'], 400);
        }
        $rpc = json_decode($request->body(), false, 16);
        $id = $rpc->id ?? null;
        $error = static fn(int $code, string $message, int $status = 200) => Response::json([
            'jsonrpc' => '2.0', 'id' => is_int($id) || is_string($id) ? $id : null,
            'error' => compact('code', 'message'),
        ], $status);
        if (json_last_error() !== JSON_ERROR_NONE) return $error(-32700, 'Parse error', 400);
        if (($rpc->jsonrpc ?? null) !== '2.0' || !is_string($rpc->method ?? null)) {
            return $error(-32600, 'Invalid request', 400);
        }
        if (!property_exists($rpc, 'id')) return Response::accepted();
        if (!is_string($id) && !is_int($id)) return $error(-32600, 'Invalid id', 400);
        $params = $rpc->params ?? new \stdClass();
        if (!is_object($params)) return $error(-32602, 'Invalid params');
        $result = match ($rpc->method) {
            'initialize' => [
                'protocolVersion' => in_array($params->protocolVersion ?? null, self::VERSIONS, true)
                    ? $params->protocolVersion : self::VERSIONS[0],
                'capabilities' => ['tools' => (object) ['listChanged' => false]],
                'serverInfo' => ['name' => 'zirve-akademi', 'version' => '1.0.0'],
                'instructions' => 'Only process supplied study data. Return review links unchanged. Never claim a draft has been saved.',
            ],
            'ping' => new \stdClass(),
            'tools/list' => ['tools' => self::tools()],
            'tools/call' => self::call($params, rtrim($origin, '/')),
            default => false,
        };
        if ($result === false) return $error(-32601, 'Method not found');
        if ($result === null) return $error(-32602, 'Unknown tool or invalid arguments');
        return Response::json(['jsonrpc' => '2.0', 'id' => $id, 'result' => $result]);
    }

    private static function schema(array $fields): array
    {
        return ['type' => 'object', 'properties' => $fields, 'required' => array_keys($fields), 'additionalProperties' => false];
    }

    private static function tools(): array
    {
        $date = ['type' => 'string', 'format' => 'date'];
        $number = ['type' => 'integer', 'minimum' => 0, 'maximum' => 40];
        $text = ['type' => 'string', 'minLength' => 1, 'maxLength' => 60];
        $row = self::schema(['subject' => $text, 'correct' => $number, 'wrong' => $number, 'blank' => $number]);
        $rows = ['type' => 'array', 'minItems' => 1, 'maxItems' => 10, 'items' => $row];
        $day = self::schema(['date' => $date, 'subject' => $text,
            'task' => ['type' => 'string', 'minLength' => 1, 'maxLength' => 140]]);
        $spec = [
            ['zirve_net', 'Compute YKS nets by subject from supplied counts. No account lookup.', ['rows' => $rows]],
            ['zirve_plan', 'Prepare up to seven dated tasks. Show the preview URL for manual approval. No account access.',
                ['days' => ['type' => 'array', 'minItems' => 1, 'maxItems' => 7, 'items' => $day]]],
            ['zirve_deneme', 'Prepare a full YKS exam for review. Use Zirve subject keys from the skill. Ask for missing counts. No save.',
                ['date' => $date, 'name' => $text, 'track' => ['type' => 'string', 'enum' => self::TRACKS], 'rows' => $rows]],
        ];
        return array_map(static fn($s) => ['name' => $s[0], 'description' => $s[1], 'inputSchema' => self::schema($s[2]),
            'annotations' => ['readOnlyHint' => true, 'openWorldHint' => false, 'destructiveHint' => false]], $spec);
    }

    private static function valid(mixed $value, array $schema): bool
    {
        switch ($schema['type']) {
            case 'object':
                if (!is_object($value) || count((array) $value) !== count($schema['properties'])) return false;
                foreach ($schema['properties'] as $key => $field) {
                    if (!self::valid($value->$key ?? null, $field)) return false;
                }
                return true;
            case 'array':
                if (!is_array($value) || count($value) < $schema['minItems'] || count($value) > $schema['maxItems']) return false;
                foreach ($value as $item) if (!self::valid($item, $schema['items'])) return false;
                return true;
            case 'integer':
                return is_int($value) && $value >= $schema['minimum'] && $value <= $schema['maximum'];
            case 'string':
                if (!is_string($value) || trim($value) === '' || preg_match('/[\x00-\x1f]/', $value)) return false;
                if (isset($schema['enum'])) return in_array($value, $schema['enum'], true);
                if (isset($schema['format'])) {
                    return preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $value, $m)
                        && checkdate((int) $m[2], (int) $m[3], (int) $m[1]);
                }
                return mb_strlen($value) <= $schema['maxLength'];
        }
        return false;
    }

    private static function call(object $params, string $origin): ?array
    {
        $name = $params->name ?? null;
        $args = $params->arguments ?? null;
        $tools = array_column(self::tools(), 'inputSchema', 'name');
        if (!is_string($name) || !isset($tools[$name]) || !self::valid($args, $tools[$name])) return null;
        $output = [];
        if (isset($args->rows)) {
            $nets = [];
            foreach ($args->rows as $row) {
                $count = $row->correct + $row->wrong + $row->blank;
                if ($count < 1 || $count > 40 || isset($nets[$row->subject])) return null;
                $nets[$row->subject] = $row->correct - $row->wrong / 4;
            }
            $output = ['nets' => $nets, 'total' => array_sum($nets)];
        }
        if ($name !== 'zirve_net') {
            $draft = ['kind' => $name === 'zirve_plan' ? 'plan' : 'exam'] + (array) $args;
            $output['review'] = $origin . '/#/ayarlar?zirve=' . rawurlencode(Json::encode($draft));
            $output['saved'] = false;
        }
        return ['content' => [['type' => 'text', 'text' => Json::encode($output)]]];
    }
}
