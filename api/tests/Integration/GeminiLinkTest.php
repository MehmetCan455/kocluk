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

    private function link(bool $canAdd, string $email, bool $resources=false, bool $actions=false, string $callback='https://oauth-redirect.googleusercontent.com/r/test', bool $edits=false, string $method='client_secret_post'): array
    {
        $account = $this->register(['email'=>$email]);
        $csrf = ['X-CSRF-Token'=>$this->csrf($account)];
        $jar = $this->jar($account);
        $client = $this->payload($this->post('/api/mcp/register',[
            'redirect_uris'=>[$callback],'token_endpoint_auth_method'=>$method]));
        $verifier = bin2hex(random_bytes(32));
        $q = ['client_id'=>$client['client_id'],'state'=>'special+/=&','response_type'=>'code',
            'redirect_uri'=>$callback,'code_challenge_method'=>'S256','resource'=>self::ORIGIN.'/mcp',
            'code_challenge'=>rtrim(strtr(base64_encode(hash('sha256',$verifier,true)),'+/','-_'),'=')];
        $start = $this->app()->handle(Request::create('GET','/api/mcp/authorize?'.http_build_query($q)));
        self::assertSame(302,$start->status());
        self::assertStringStartsWith(self::ORIGIN.'/#/gemini-bagla?', $start->header('Location'));
        self::assertSame(403,$this->post('/api/mcp/consent',$q,[],$jar)->status());
        self::assertSame(400,$this->post('/api/mcp/consent',['redirect_uri'=>$callback.'2']+$q,$csrf,$jar)->status());
        $ok = $this->post('/api/mcp/consent',$q+['allow'=>true,'canAdd'=>$canAdd,'resources'=>$resources,'studyActions'=>$actions,'planEdits'=>$edits],$csrf,$jar);
        parse_str(parse_url($this->payload($ok)['redirect'],PHP_URL_QUERY),$reply);
        self::assertSame($q['state'],$reply['state']);
        self::assertSame(self::ORIGIN,$reply['iss']);
        $credentials = array_intersect_key($client,['client_id'=>1,'client_secret'=>1]);
        $exchange = $credentials+['grant_type'=>'authorization_code','code'=>$reply['code'],'redirect_uri'=>$callback,'code_verifier'=>$verifier];
        self::assertSame('invalid_grant',$this->token(['code_verifier'=>str_repeat('x',64)]+$exchange)['error']);
        $tokens = $this->token($exchange);
        self::assertSame('invalid_grant',$this->token($exchange)['error']);
        return [$tokens,$credentials,$csrf,$jar];
    }

    public function test_chatgpt_exam_import_checks_totals_is_atomic_and_scoped(): void
    {
        [$chat,,, $jar] = $this->link(true,'chat@example.org',true,true,'https://chatgpt.com/connector_platform_oauth_redirect');
        [$older] = $this->link(true,'old@example.org',true);
        [$other] = $this->link(true,'other@example.org',true,true,'https://chatgpt.com/connector/oauth/abc-123');
        $state = $this->payload($this->app()->handle(Request::create('GET','/api/mcp/connection',[],'',$jar)));
        self::assertTrue($state['chatgpt']);
        self::assertFalse($state['gemini']);
        self::assertTrue($state['studyActions']);
        $token = $chat['access_token'];
        $result = $this->payload($this->post('/mcp',['jsonrpc'=>'2.0','id'=>1,'method'=>'tools/list'],
            ['Authorization'=>'Bearer '.$token]))['result'];
        $tools = array_column($result['tools'],null,'name');
        self::assertCount(17,$tools);
        self::assertArrayNotHasKey('zirve_gorev_sil',$tools);
        self::assertTrue($tools['zirve_deneme_kontrol']['annotations']['readOnlyHint']);
        self::assertFalse($tools['zirve_gorev_tamamla']['annotations']['readOnlyHint']);
        self::assertSame(['zirve.study'],$tools['zirve_deneme_ekle']['securitySchemes'][0]['scopes']);
        $call = fn($name,$args) => $this->rpc($token,$name,$args)['result'];
        $args = ['name'=>'Branş A','date'=>'2026-12-01','track'=>'tyt','branch'=>'tyt-fen',
            'rows'=>[['subject'=>'tyt-fen','correct'=>16,'wrong'=>3,'blank'=>1]]];
        self::assertSame(-32602,$this->rpc($older['access_token'],'zirve_deneme_ekle',$args)['error']['code']);
        self::assertStringContainsString('"total":15.25',$call('zirve_deneme_kontrol',$args)['content'][0]['text']);
        self::assertSame(0,$this->countRows('exams'));
        $bad = $args;
        $bad['rows'][0]['blank'] = 0;
        self::assertTrue($call('zirve_deneme_ekle',$bad)['isError']);
        self::assertStringContainsString('"saved":true',$call('zirve_deneme_ekle',$args)['content'][0]['text']);
        self::assertTrue($call('zirve_deneme_ekle',$args)['isError']);
        $full = ['name'=>'AYT A','date'=>'2026-12-02','track'=>'sayisal','rows'=>[]];
        foreach (['matematik'=>40,'fizik'=>14,'kimya'=>13,'biyoloji'=>13] as $key=>$questions) {
            $full['rows'][] = ['subject'=>'ayt-'.$key,'correct'=>$questions-2,'wrong'=>1,'blank'=>1];
        }
        self::assertTrue($call('zirve_deneme_ekle',$full)['isError']);
        self::assertSame(1,$this->countRows('exams'));
        self::assertSame(2,$this->countRows('sync_changes'));
        $user = $this->userRow('chat@example.org')['id'];
        foreach ($full['rows'] as $row) {
            TestDatabase::database()->execute("INSERT INTO subjects (user_id,id,seed_key,exam,name,slug,icon,updated_at)
                VALUES (?, ?,?,'AYT',?,?,'',NOW())",[$user,$row['subject'],$row['subject'],$row['subject'],$row['subject']]);
        }
        self::assertStringContainsString('"total":71',$call('zirve_deneme_ekle',$full)['content'][0]['text']);
        self::assertSame(5,$this->countRows('exam_results'));
        self::assertSame(7,$this->countRows('sync_changes'));
        $history = ['through'=>'2026-12-03'];
        self::assertStringContainsString('AYT A',$call('zirve_deneme_gecmisi',$history)['content'][0]['text']);
        self::assertStringContainsString('"count":0',$this->rpc($other['access_token'],'zirve_deneme_gecmisi',$history)['result']['content'][0]['text']);
    }

    public function test_all_exam_formats_can_be_checked_without_writing(): void
    {
        [$login] = $this->link(true,'preview@example.org',true,true);
        $preview = fn($args) => $this->rpc($login['access_token'],'zirve_deneme_kontrol',
            ['name'=>'Test','date'=>'2026-01-01']+$args);
        foreach (['tyt'=>120,'sayisal'=>80,'ea'=>80,'sozel'=>80] as $track=>$total) {
            $lit = ['edebiyat'=>24,'tarih-1'=>10,'cografya-1'=>6];
            $subjects = match ($track) {
                'tyt'=>['turkce'=>40,'tarih'=>5,'cografya'=>5,'felsefe'=>5,'din-kulturu'=>5,'matematik'=>30,'geometri'=>10,'fizik'=>7,'kimya'=>7,'biyoloji'=>6],
                'sayisal'=>['matematik'=>40,'fizik'=>14,'kimya'=>13,'biyoloji'=>13],
                'ea'=>$lit+['matematik'=>30,'geometri'=>10],
                'sozel'=>$lit+['tarih-2'=>11,'cografya-2'=>11,'felsefe-grubu'=>12,'din-kulturu'=>6],
            };
            $rows = [];
            foreach ($subjects as $key=>$count) {
                $rows[] = ['subject'=>($track==='tyt' ? 'tyt-' : 'ayt-').$key,'correct'=>$count,'wrong'=>0,'blank'=>0];
            }
            $output = $preview(compact('track','rows'))['result'];
            self::assertStringContainsString('"total":'.$total,$output['content'][0]['text']);
            array_pop($rows);
            self::assertTrue($preview(compact('track','rows'))['result']['isError']);
        }
        foreach (\Kocluk\Api\StudyExam::BRANCHES as $branch=>$count) {
            $track = str_starts_with($branch,'tyt-') ? 'tyt' : explode('-',$branch)[1];
            $rows = [['subject'=>$branch,'correct'=>0,'wrong'=>$count,'blank'=>0]];
            $output = $preview(compact('track','rows','branch'))['result'];
            self::assertStringContainsString('"total":'.(-$count/4),$output['content'][0]['text']);
        }
        self::assertSame(0,$this->countRows('exams'));
    }

    public function test_progress_requires_own_resources_and_ignores_retries(): void
    {
        [$a] = $this->link(true,'me@example.org',true,true);
        [$b] = $this->link(true,'other@example.org',true,true);
        $user = $this->userRow('me@example.org')['id'];
        $db = TestDatabase::database();
        $db->execute("INSERT INTO subjects (user_id,id,seed_key,exam,name,slug,icon,updated_at)
            VALUES (?, 's','tyt-matematik','TYT','Matematik','matematik','',NOW())",[$user]);
        $db->execute("INSERT INTO topics (user_id,id,subject_id,name,created_at,updated_at)
            VALUES (?, 't','s','Kümeler',NOW(),NOW())",[$user]);
        $db->execute("INSERT INTO user_books (user_id,id,book_id,total_pages_override,note,created_at,updated_at)
            VALUES (?, 'b','65ade09c-5573-59b3-b43d-d7a6536c2e25',80,'private',NOW(),NOW())",[$user]);
        foreach (['zirve_sayfa_ekle'=>['userBookId'=>'b','fromPage'=>4,'toPage'=>15], 'zirve_konu_tamamla'=>['topicId'=>'t']] as $name=>$args) {
            self::assertTrue($this->rpc($b['access_token'],$name,$args)['result']['isError']);
            foreach (['true','false'] as $saved) {
                $result = $this->rpc($a['access_token'],$name,$args)['result'];
                self::assertStringContainsString('"saved":'.$saved,$result['content'][0]['text']);
            }
        }
        self::assertSame(3,$this->countRows('sync_changes'));
        self::assertStringContainsString('"lastPage":15',$this->rpc($a['access_token'],'zirve_kitaplik')['result']['content'][0]['text']);
        self::assertStringContainsString('"done":true',$this->rpc($a['access_token'],'zirve_konu_durumu',['subject'=>'TYT Matematik'])['result']['content'][0]['text']);
        $token = $a['access_token'];
        $days = [
            ['subject'=>'TYT Matematik','type'=>'book','date'=>'2027-01-09','userBookId'=>'b','fromPage'=>10,'toPage'=>80],
            ['subject'=>'TYT Matematik','type'=>'topic','date'=>'2027-01-10','topicId'=>'t'],
        ];
        $this->rpc($token,'zirve_gorev_ekle',compact('days'));
        $schedule = fn()=>json_decode($this->rpc($token,'zirve_programim',['start'=>'2027-01-04'])['result']['content'][0]['text'],true);
        $tasks = $schedule()['tasks'];
        self::assertCount(2,$tasks);
        foreach ($tasks as $task) {
            $args = ['taskId'=>$task['taskId']];
            self::assertTrue($this->rpc($b['access_token'],'zirve_gorev_tamamla',$args)['result']['isError']);
            self::assertStringContainsString('"saved":true',$this->rpc($token,'zirve_gorev_tamamla',$args)['result']['content'][0]['text']);
            self::assertStringContainsString('"alreadyDone":true',$this->rpc($token,'zirve_gorev_tamamla',$args)['result']['content'][0]['text']);
        }
        self::assertSame(['done','done'],array_column($schedule()['tasks'],'status'));
        self::assertSame(3,$this->countRows('activity_logs'));
        self::assertStringContainsString('"readPages":77',$this->rpc($token,'zirve_kitaplik')['result']['content'][0]['text']);
        $last = $this->rpc($token,'zirve_sayfa_ekle',['userBookId'=>'b','fromPage'=>1,'toPage'=>3]);
        self::assertStringContainsString('"done":true',$last['result']['content'][0]['text']);
        self::assertSame('completed',$db->fetchOne("SELECT status FROM user_books WHERE user_id=?",[$user])['status']);
    }

    private function claude(string $email): array
    {
        return $this->link(true,$email,true,true,'https://claude.ai/api/mcp/auth_callback',true,'none');
    }

    private function toolOutput(string $token, string $name, array $args = []): array
    {
        $result = $this->rpc($token,$name,$args)['result'];
        self::assertArrayNotHasKey('isError',$result,$result['content'][0]['text']);
        return json_decode($result['content'][0]['text'],true);
    }

    public function test_claude_public_client_connects_refreshes_and_lists_edit_tools(): void
    {
        [$tokens,$client,,$jar] = $this->claude('claude@example.org');
        self::assertArrayNotHasKey('client_secret',$client);
        $state = $this->payload($this->app()->handle(Request::create('GET','/api/mcp/connection',[],'',$jar)));
        self::assertTrue($state['claude']);
        self::assertFalse($state['chatgpt']);
        self::assertFalse($state['gemini']);
        self::assertTrue($state['planEdits']);
        $new = $this->token($client+['grant_type'=>'refresh_token','refresh_token'=>$tokens['refresh_token'],'resource'=>self::ORIGIN.'/mcp']);
        $tools = array_column($this->payload($this->post('/mcp',['jsonrpc'=>'2.0','id'=>1,'method'=>'tools/list'],
            ['Authorization'=>'Bearer '.$new['access_token']]))['result']['tools'],null,'name');
        self::assertCount(21,$tools);
        self::assertTrue($tools['zirve_gorev_sil']['annotations']['destructiveHint']);
        self::assertFalse($tools['zirve_gorev_sil']['annotations']['readOnlyHint']);
        self::assertFalse($tools['zirve_gorev_ekle']['annotations']['destructiveHint']);
        self::assertTrue($tools['zirve_sinav_takvimi']['annotations']['readOnlyHint']);
        self::assertSame(201,$this->post('/api/mcp/register',['token_endpoint_auth_method'=>'none',
            'redirect_uris'=>['https://claude.ai/api/mcp/auth_callback','https://claude.com/api/mcp/auth_callback']])->status());
        self::assertSame(400,$this->post('/api/mcp/register',['redirect_uris'=>['https://claude.ai/api/mcp/auth_callback',
            'https://chatgpt.com/connector_platform_oauth_redirect']])->status());
    }

    public function test_plan_edits_are_scoped_and_reopening_restores_book_progress(): void
    {
        [$a] = $this->claude('plan@example.org');
        [$b] = $this->claude('stranger@example.org');
        [$old] = $this->link(true,'level3@example.org',true,true);
        $token = $a['access_token'];
        $db = TestDatabase::database();
        $user = $this->userRow('plan@example.org')['id'];
        $db->execute("INSERT INTO user_books (user_id,id,book_id,total_pages_override,note,created_at,updated_at)
            VALUES (?, 'b','65ade09c-5573-59b3-b43d-d7a6536c2e25',80,'private',NOW(),NOW())",[$user]);
        $this->toolOutput($token,'zirve_gorev_ekle',['days'=>[
            ['subject'=>'TYT Matematik','type'=>'book','date'=>'2027-01-04','userBookId'=>'b','fromPage'=>1,'toPage'=>80],
            ['subject'=>'TYT Matematik','type'=>'free','date'=>'2027-01-05','task'=>'Branş denemesi'],
        ]]);
        $week = fn(string $start) => $this->toolOutput($token,'zirve_programim',['start'=>$start])['tasks'];
        [$book,$free] = array_column($week('2027-01-04'),'taskId');
        foreach (['zirve_gorev_sil'=>[],'zirve_gorev_geri_al'=>[],'zirve_gorev_tasi'=>['date'=>'2027-01-06']] as $name=>$args) {
            $args += ['taskId'=>$free];
            self::assertTrue($this->rpc($b['access_token'],$name,$args)['result']['isError']);
            self::assertSame(-32602,$this->rpc($old['access_token'],$name,$args)['error']['code']);
        }
        // Occupied cell, then the same week, then a week that does not exist yet.
        self::assertTrue($this->rpc($token,'zirve_gorev_tasi',['taskId'=>$free,'date'=>'2027-01-04'])['result']['isError']);
        self::assertSame('2027-01-05',$week('2027-01-04')[1]['date']);
        self::assertTrue($this->toolOutput($token,'zirve_gorev_tasi',['taskId'=>$free,'date'=>'2027-01-07'])['saved']);
        self::assertSame(1,$this->countRows('schedule_rows'));
        self::assertFalse($this->toolOutput($token,'zirve_gorev_tasi',['taskId'=>$free,'date'=>'2027-01-07'])['saved']);
        self::assertTrue($this->toolOutput($token,'zirve_gorev_tasi',['taskId'=>$free,'date'=>'2027-01-13'])['saved']);
        self::assertCount(1,$week('2027-01-04'));
        $moved = $week('2027-01-11')[0];
        self::assertSame(['2027-01-13','TYT Matematik',$free],[$moved['date'],$moved['subject'],$moved['taskId']]);

        $this->toolOutput($token,'zirve_gorev_tamamla',['taskId'=>$book]);
        self::assertSame('completed',$db->fetchOne('SELECT status FROM user_books WHERE user_id=?',[$user])['status']);
        self::assertTrue($this->rpc($token,'zirve_gorev_tasi',['taskId'=>$book,'date'=>'2027-01-08'])['result']['isError']);
        self::assertSame('planned',$this->toolOutput($token,'zirve_gorev_geri_al',['taskId'=>$book])['status']);
        self::assertFalse($this->toolOutput($token,'zirve_gorev_geri_al',['taskId'=>$book])['saved']);
        self::assertSame('active',$db->fetchOne('SELECT status FROM user_books WHERE user_id=?',[$user])['status']);
        self::assertSame(0,$this->toolOutput($token,'zirve_kitaplik')['books'][0]['readPages']);
        // The task can be completed again after reopening, and deleting it keeps the pages.
        $this->toolOutput($token,'zirve_gorev_tamamla',['taskId'=>$book]);
        self::assertTrue($this->toolOutput($token,'zirve_gorev_sil',['taskId'=>$book])['deleted']);
        self::assertTrue($this->rpc($token,'zirve_gorev_sil',['taskId'=>$book])['result']['isError']);
        self::assertSame([],$week('2027-01-04'));
        self::assertSame(1,(int)$db->fetchOne('SELECT COUNT(*) AS n FROM activity_logs WHERE deleted_at IS NULL')['n']);

        $task = $db->fetchOne('SELECT week_id,row_id FROM schedule_tasks WHERE id=?',[$free]);
        $chain = $db->fetchAll('SHOW COLUMNS FROM schedule_page_chains');
        $values = ['id'=>'chain','user_id'=>$user,'week_id'=>$task['week_id'],'row_id'=>$task['row_id']];
        foreach ($chain as $column) {
            if (isset($values[$column['Field']]) || $column['Null'] === 'YES' || $column['Default'] !== null || $column['Extra'] !== '') continue;
            $values[$column['Field']] = match (true) {
                str_contains($column['Type'],'date') => '2027-01-01',
                str_contains($column['Type'],'int') => 2,
                default => '[]',
            };
        }
        $db->execute('INSERT INTO schedule_page_chains (`'.implode('`,`',array_keys($values)).'`) VALUES ('
            .implode(',',array_fill(0,count($values),'?')).')',array_values($values));
        self::assertTrue($this->rpc($token,'zirve_gorev_sil',['taskId'=>$free])['result']['isError']);
    }

    public function test_trend_summary_and_exam_date_use_only_own_comparable_records(): void
    {
        [$a] = $this->claude('trend@example.org');
        [$b] = $this->claude('empty@example.org');
        $token = $a['access_token'];
        $db = TestDatabase::database();
        $user = $this->userRow('trend@example.org')['id'];
        foreach (['tyt-turkce','tyt-matematik','tyt-geometri'] as $i=>$key) {
            $db->execute("INSERT INTO subjects (user_id,id,seed_key,exam,name,slug,icon,sort_order,updated_at)
                VALUES (?,?,?,'TYT',?,?,'',?,NOW())",[$user,$key,$key,$key,$key,$i]);
        }
        $exams = [
            'e1'=>['2026-11-01',['tyt-turkce'=>[20,4],'tyt-matematik'=>[20,0]]],
            'e2'=>['2026-11-15',['tyt-turkce'=>[25,0]]],
            'e3'=>['2026-12-01',['tyt-turkce'=>[30,0],'tyt-matematik'=>[20,4],'tyt-geometri'=>[6,0]]],
        ];
        foreach ($exams as $id=>[$date,$rows]) {
            $db->execute("INSERT INTO exams (user_id,id,type,name,date,note,created_at,updated_at) VALUES (?,?,'TYT',?,?,'private',NOW(),NOW())",[$user,$id,$id,$date]);
            foreach ($rows as $subject=>[$correct,$wrong]) {
                $db->execute('INSERT INTO exam_results (user_id,id,exam_id,subject_id,correct,wrong,blank,net,updated_at) VALUES (?,?,?,?,?,?,0,0,NOW())',
                    [$user,"$id-$subject",$id,$subject,$correct,$wrong]);
            }
        }
        $trend = $this->toolOutput($token,'zirve_net_gelisimi',['track'=>'tyt']);
        self::assertSame(['e1','e3'],array_column($trend['exams'],'name'));
        self::assertEquals(['count'=>2,'first'=>39,'last'=>55,'change'=>16,'average'=>47,'best'=>55],$trend['total']);
        $lessons = array_column($trend['dersler'],null,'subject');
        self::assertSame(3,$lessons['TYT Türkçe']['count']);
        self::assertEquals(5,$lessons['TYT Matematik']['change']);
        self::assertSame(0,$this->toolOutput($token,'zirve_net_gelisimi',['track'=>'sayisal'])['count']);
        self::assertSame(0,$this->toolOutput($b['access_token'],'zirve_net_gelisimi',['track'=>'tyt'])['count']);
        self::assertTrue($this->rpc($token,'zirve_net_gelisimi',['track'=>'tyt','branch'=>'ayt-ea-matematik'])['result']['isError']);

        $this->toolOutput($token,'zirve_gorev_ekle',['days'=>[
            ['subject'=>'TYT Türkçe','type'=>'free','date'=>'2027-01-04','task'=>'Paragraf'],
            ['subject'=>'TYT Türkçe','type'=>'free','date'=>'2027-01-05','task'=>'Paragraf'],
        ]]);
        $id = $this->toolOutput($token,'zirve_programim',['start'=>'2027-01-04'])['tasks'][0]['taskId'];
        $this->toolOutput($token,'zirve_gorev_tamamla',['taskId'=>$id]);
        // 22:30 UTC is already the next day in Türkiye.
        $db->execute("INSERT INTO activity_logs (user_id,id,type,user_book_id,from_page,to_page,source,created_at)
            VALUES (?, 'log','book_pages','b',11,20,'manual','2027-01-03 22:30:00')",[$user]);
        $range = ['from'=>'2027-01-04','to'=>'2027-01-10'];
        $summary = $this->toolOutput($token,'zirve_calisma_ozeti',$range);
        self::assertSame(['done'=>1,'missed'=>0,'planned'=>1],$summary['tasks']);
        self::assertSame(10,$summary['loggedPages']);
        self::assertSame(1,$summary['daysWithRecords']);
        self::assertSame(0,$this->toolOutput($b['access_token'],'zirve_calisma_ozeti',$range)['loggedPages']);
        foreach ([['from'=>'2027-01-10','to'=>'2027-01-04'],['from'=>'2027-01-01','to'=>'2027-04-03']] as $bad) {
            self::assertTrue($this->rpc($token,'zirve_calisma_ozeti',$bad)['result']['isError']);
        }

        self::assertNull($this->toolOutput($token,'zirve_sinav_takvimi')['examDate']);
        $tomorrow = (new \DateTimeImmutable('tomorrow',new \DateTimeZone('Europe/Istanbul')))->format('Y-m-d');
        $db->execute('INSERT INTO user_settings (user_id,data,updated_at) VALUES (?,?,NOW())',
            [$user,json_encode(['examDate'=>$tomorrow,'examName'=>'YKS','profileName'=>'private'])]);
        $exam = $this->toolOutput($token,'zirve_sinav_takvimi');
        self::assertSame(1,$exam['daysLeft']);
        self::assertStringNotContainsString('private',json_encode($exam));
    }

    public function test_authorized_get_cannot_dispatch_mcp_tools(): void
    {
        [$credentials] = $this->link(true,'probe@example.org',true,true);
        $request = Request::create('GET','/mcp',['Authorization'=>'Bearer '.$credentials['access_token']]);
        $response = $this->app()->handle($request);
        self::assertSame(405, $response->status());
        self::assertSame('POST', $response->header('Allow'));
    }

    public function test_discovery_does_not_accept_cookie_or_arbitrary_redirect(): void
    {
        $r = $this->post('/mcp',['method'=>'initialize'],[],$this->jar($this->register()));
        self::assertSame(401,$r->status());
        self::assertStringContainsString('/.well-known/oauth-protected-resource/mcp',$r->header('WWW-Authenticate'));
        foreach (['GET','HEAD'] as $method) {
            $probe = $this->app()->handle(Request::create($method,'/mcp'));
            self::assertSame(401,$probe->status());
            self::assertSame($r->header('WWW-Authenticate'),$probe->header('WWW-Authenticate'));
            if ($method === 'HEAD') self::assertSame('', $probe->body());
        }
        foreach (['oauth-protected-resource','oauth-protected-resource/mcp','oauth-authorization-server'] as $path) {
            $head = $this->app()->handle(Request::create('HEAD','/.well-known/'.$path));
            self::assertSame(200,$head->status());
            self::assertSame('', $head->body());
            self::assertSame(200,$this->app()->handle(Request::create('GET','/.well-known/'.$path))->status());
        }
        foreach (['https://example.org/r/test','https://chatgpt.com.example.org/connector_platform_oauth_redirect',
            'https://chatgpt.com/connector/oauth/../x','https://claude.ai.example.org/api/mcp/auth_callback',
            'https://claude.ai/api/mcp/auth_callback?next=x','http://claude.ai/api/mcp/auth_callback','https://claude.ai/api/mcp/auth_callback/x','https://chatgpt.com/connector/oauth/x?next=y'] as $url) {
            self::assertSame(400,$this->post('/api/mcp/register',['redirect_uris'=>[$url]])->status());
        }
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

    public function test_plan_and_add_two_hundred_tasks_and_reject_overflow(): void
    {
        [$credentials] = $this->link(true,'large@example.org',true,true);
        $token = $credentials['access_token'];
        $days = [];
        for ($i=0; $i<200; $i++) {
            $days[] = ['date'=>sprintf('2027-01-%02d',4 + $i % 7),'subject'=>'Çalışma grubu örnek uzun ders başlığı '.intdiv($i,7),
                'type'=>'free','task'=>'Çözülemeyen örnekleri gözden geçir',];
        }
        foreach (['zirve_plan','zirve_gorev_ekle'] as $tool) {
            self::assertSame(-32602,$this->rpc($token,$tool,['days'=>[...$days,$days[0]]])['error']['code']);
        }
        $preview = json_decode($this->rpc($token,'zirve_plan',compact('days'))['result']['content'][0]['text'],true);
        self::assertGreaterThan(12000,strlen($preview['review']));
        self::assertSame(0,$this->countRows('schedule_tasks'));
        $saved = json_decode($this->rpc($token,'zirve_gorev_ekle',compact('days'))['result']['content'][0]['text'],true);
        self::assertSame(200,$saved['added']);
        $week = json_decode($this->rpc($token,'zirve_programim',['start'=>'2027-01-04'])['result']['content'][0]['text'],true);
        self::assertCount(200,$week['tasks']);
        self::assertFalse($week['truncated']);
        self::assertSame(200,array_sum(array_column($week['calendar'],'taskCount')));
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
