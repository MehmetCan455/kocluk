<?php

declare(strict_types=1);

namespace Kocluk\Api\Tests\Integration;

use Kocluk\Api\Http\Request;
use Kocluk\Api\Http\Response;
use Kocluk\Api\Support\Json;
use Kocluk\Api\Tests\Support\ApiTestCase;

final class StudyMcpTest extends ApiTestCase
{
    private function send(string $method, array $params = [], array $headers = []): Response
    {
        return $this->app()->handle(Request::create('POST', '/api/mcp',
            $headers + ['Content-Type' => 'application/json; charset=utf-8'],
            Json::encode(['jsonrpc' => '2.0', 'id' => 0, 'method' => $method, 'params' => (object) $params])));
    }

    public function test_handshake_and_discovery(): void
    {
        $init = $this->payload($this->send('initialize', ['protocolVersion' => '2025-11-25']));
        self::assertSame('2025-11-25', $init['result']['protocolVersion']);
        self::assertStringContainsString('deneme veya konu uydurma', $init['result']['instructions']);
        self::assertSame(0, $init['id']);
        $ack = $this->app()->handle(Request::create('POST', '/api/mcp', ['Content-Type' => 'application/json'],
            '{"jsonrpc":"2.0","method":"notifications/initialized"}'));
        self::assertSame(202, $ack->status());
        self::assertSame('', $ack->body());
        self::assertSame(['zirve_net','zirve_plan','zirve_deneme'],
            array_column($this->payload($this->send('tools/list'))['result']['tools'], 'name'));
        self::assertSame(405, $this->app()->handle(Request::create('GET', '/api/mcp'))->status());
    }

    public function test_stateless_drafts_and_net(): void
    {
        $rows = [['subject'=>'ayt-fizik','correct'=>10,'wrong'=>3,'blank'=>1]];
        $exam = ['rows'=>$rows,'date'=>'2026-12-20','name'=>'YKS','track'=>'sayisal'];
        $days = [['date'=>'2026-12-20','subject'=>'Kimya','task'=>'Çözeltiler & hız + %']];
        foreach (['zirve_plan'=>compact('days'), 'zirve_deneme'=>$exam, 'zirve_net'=>compact('rows')] as $name=>$arguments) {
            $response = $this->send('tools/call', compact('name','arguments'));
            self::assertSame([], $response->cookies());
            $output = Json::decode($this->payload($response)['result']['content'][0]['text']);
            if ($name !== 'zirve_plan') self::assertSame(9.25, $output['total']);
            if ($name !== 'zirve_net') {
                self::assertFalse($output['saved']);
                self::assertStringStartsWith(self::ORIGIN . '/#/ayarlar?zirve=', $output['review']);
                $draft = Json::decode(base64_decode(strtr(explode('v2.', $output['review'], 2)[1], '-_', '+/')));
                self::assertSame(['kind'=>$name === 'zirve_plan' ? 'plan' : 'exam'] + $arguments, $draft);
            }
        }
    }

    public function test_plan_preview_validates_short_titles_and_explicit_single_day(): void
    {
        $days = [
            ['date'=>'2027-01-10','subject'=>'tyt-turkce','task'=>'Branş denemesi'],
            ['date'=>'2027-01-10','subject'=>'AYT Cografya 1','task'=>'10 soru'],
        ];
        $plan = fn($args) => $this->payload($this->send('tools/call',['name'=>'zirve_plan','arguments'=>$args]))['result'];
        self::assertTrue($plan(compact('days'))['isError']);
        $preview = Json::decode($plan(['days'=>$days,'singleDay'=>true])['content'][0]['text']);
        $draft = Json::decode(base64_decode(strtr(explode('v2.', $preview['review'], 2)[1], '-_', '+/')));
        self::assertArrayNotHasKey('singleDay',$draft);
        self::assertSame('AYT Coğrafya-1',$draft['days'][1]['subject']);
        $days[0]['task'] = str_repeat('Uzun ',10);
        self::assertTrue($plan(['days'=>$days,'singleDay'=>true])['isError']);
    }

    public function test_rejects_foreign_origins_invalid_parameters_and_session_writes(): void
    {
        self::assertSame(403, $this->send('tools/list', [], ['Origin'=>'https://example.org'])->status());
        self::assertSame(415, $this->send('tools/list', [], ['Content-Type'=>'text/plain'])->status());
        self::assertSame(400, $this->send('tools/list', [], ['MCP-Protocol-Version'=>'bad'])->status());
        self::assertSame(401, $this->app()->handle(Request::create('POST','/api/sync/push'))->status());
        foreach ([
            ['name'=>'zirve_plan','arguments'=>['days'=>[['date'=>'2026-02-30','subject'=>'x','task'=>'y']]]],
            ['name'=>'zirve_net','arguments'=>['userId'=>'other','rows'=>[]]],
            ['name'=>'zirve_net','arguments'=>['rows'=>[['subject'=>'x','correct'=>38,'wrong'=>5,'blank'=>0]]]],
            ['name'=>'export_account'],
        ] as $params) {
            self::assertSame(-32602, $this->payload($this->send('tools/call', $params))['error']['code']);
        }
    }
}
