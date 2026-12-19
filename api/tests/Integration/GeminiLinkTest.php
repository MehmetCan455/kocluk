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

    private function link(bool $canAdd, string $email, bool $resources=false): array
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
        $ok = $this->post('/api/mcp/consent',$q+['allow'=>true,'canAdd'=>$canAdd,'resources'=>$resources],$csrf,$jar);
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

    public function test_branch_result_and_native_task_resources_are_scoped(): void
    {
        [$credentials] = $this->link(true,'native@example.org',true);
        [$legacy] = $this->link(true,'legacy@example.org');
        [$second] = $this->link(true,'second@example.org',true);
        $token = $credentials['access_token'];
        $user = $this->userRow('native@example.org')['id'];
        $db = TestDatabase::database();
        $db->execute("INSERT INTO exams (user_id,id,type,kind,branch,name,date,note,created_at,updated_at)
            VALUES (?, 'e','TYT','branch','tyt-turkce','private','2027-01-10','private',NOW(),NOW())",[$user]);
        $db->execute("INSERT INTO exam_results (user_id,id,exam_id,subject_id,correct,wrong,blank,net,updated_at)
            VALUES (?, 'r','e','tyt-turkce',34,4,2,33,NOW())",[$user]);
        $exams = json_decode($this->rpc($token,'zirve_son_denemeler',['kind'=>'branch'])['result']['content'][0]['text'],true);
        self::assertSame('TYT Türkçe',$exams['exams'][0]['results'][0]['subject']);
        self::assertSame(33,$exams['exams'][0]['recordedNet']);
        $db->execute("INSERT INTO subjects (user_id,id,seed_key,exam,name,slug,icon,updated_at)
            VALUES (?, 's','tyt-matematik','TYT','Matematik','matematik','',NOW())",[$user]);
        $db->execute("INSERT INTO topics (user_id,id,subject_id,name,created_at,updated_at)
            VALUES (?, 't','s','Kümeler',NOW(),NOW())",[$user]);
        $db->execute("INSERT INTO user_books (user_id,id,book_id,total_pages_override,note,created_at,updated_at)
            VALUES (?, 'b','65ade09c-5573-59b3-b43d-d7a6536c2e25',80,'private',NOW(),NOW())",[$user]);
        $args = ['subject'=>'TYT Matematik'];
        self::assertSame(-32602,$this->rpc($legacy['access_token'],'zirve_kaynaklar',$args)['error']['code']);
        $list = $this->rpc($token,'zirve_kaynaklar',$args)['result']['content'][0]['text'];
        self::assertStringContainsString('Kümeler',$list);
        self::assertStringContainsString('Bilgi Sarmal',$list);
        self::assertStringNotContainsString('private',$list);
        $days = [
            $args+['type'=>'topic','date'=>'2027-01-09','topicId'=>'t'],
            $args+['type'=>'book','date'=>'2027-01-10','userBookId'=>'b','fromPage'=>74,'toPage'=>81],
        ];
        self::assertTrue($this->rpc($token,'zirve_gorev_ekle',compact('days'))['result']['isError']);
        self::assertSame(0,$this->countRows('schedule_tasks'));
        $days[1]['toPage']=80;
        self::assertTrue($this->rpc($second['access_token'],'zirve_gorev_ekle',compact('days'))['result']['isError']);
        self::assertTrue($this->rpc($second['access_token'],'zirve_plan',['days'=>[$days[1]]])['result']['isError']);
        $draft = json_decode($this->rpc($token,'zirve_plan',compact('days'))['result']['content'][0]['text'],true);
        self::assertFalse($draft['saved']);
        self::assertStringContainsString('zirve=v2.', $draft['review']);
        $this->rpc($token,'zirve_gorev_ekle',compact('days'));
        $tasks = $db->fetchAll('SELECT type,topic_id,user_book_id,to_page FROM schedule_tasks ORDER BY day_index');
        self::assertSame(['topic','book'], array_column($tasks,'type'));
        self::assertSame('t',$tasks[0]['topic_id']);
        self::assertSame('b',$tasks[1]['user_book_id']);
        self::assertSame(80,(int)$tasks[1]['to_page']);
    }

    public function test_four_records_and_short_distributed_tasks(): void
    {
        [$tokens] = $this->link(true,'coach@example.org');
        $token = $tokens['access_token'];
        $user = $this->userRow('coach@example.org')['id'];
        $db = TestDatabase::database();
        for ($i=1; $i<=5; $i++) {
            $db->execute("INSERT INTO exams (user_id,id,type,name,date,note,created_at,updated_at,deleted_at)
                VALUES (?,?,'TYT','private',?,'',NOW(),NOW(),?)",
                [$user,"exam$i","2027-01-0$i",$i===5 ? '2027-01-06' : null]);
        }
        $output = json_decode($this->rpc($token,'zirve_son_denemeler')['result']['content'][0]['text'], true);
        self::assertSame(4,$output['count']);
        self::assertCount(4,$output['exams']);
        self::assertStringContainsString('4 deneme',$output['summary']);
        self::assertNull($output['exams'][0]['recordedNet']);
        $days = [
            ['date'=>'2027-01-10','subject'=>'tyt-turkce','task'=>'TYT Türkçe · Branş denemesi'],
            ['date'=>'2027-01-10','subject'=>'ayt-fizik','task'=>'10 soru'],
        ];
        self::assertTrue($this->rpc($token,'zirve_gorev_ekle',compact('days'))['result']['isError']);
        self::assertSame(0,$this->countRows('schedule_tasks'));
        $days[1]['date']='2027-01-09';
        $saved = $this->rpc($token,'zirve_gorev_ekle',compact('days'));
        self::assertStringContainsString('Pazar · TYT Türkçe · Branş denemesi',$saved['result']['content'][0]['text']);
        $week = json_decode($this->rpc($token,'zirve_programim',['start'=>'2027-01-04'])['result']['content'][0]['text'], true);
        self::assertSame([0,0,0,0,0,1,1],array_column($week['calendar'],'taskCount'));
        $tasks = $week['tasks'];
        self::assertCount(2,$tasks);
        self::assertSame('TYT Türkçe',$tasks[1]['subject']);
        self::assertSame('Branş denemesi',$tasks[1]['title']);
        self::assertSame('2027-01-10',$tasks[1]['date']);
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
        self::assertStringContainsString('AYT Fizik',$summary);
        self::assertStringNotContainsString('private',$summary);
        self::assertStringNotContainsString('AYT Fizik',$this->rpc($two,'zirve_son_denemeler')['result']['content'][0]['text']);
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
