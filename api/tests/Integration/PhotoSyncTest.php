<?php

declare(strict_types=1);

namespace Kocluk\Api\Tests\Integration;

use Kocluk\Api\Tests\Support\ApiTestCase;
use Kocluk\Api\Support\Uuid;

final class PhotoSyncTest extends ApiTestCase
{
    private const JPEG = '/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKpAB//Z';

    public function test_photo_requests_do_not_exhaust_the_general_ip_limit(): void
    {
        $session = $this->register();
        $body = ['op' => 'list', 'userId' => $this->payload($session)['user']['id']];
        $headers = ['X-CSRF-Token' => $this->csrf($session)];
        $jar = $this->jar($session);
        for ($i = 0; $i < 301; $i++) {
            self::assertSame(200, $this->post('/api/sync/photos', $body, $headers, $jar)->status());
        }
        self::assertSame($session->status(), $this->register(['email' => 'second@example.com'])->status());
    }

    public function test_private_photo_revisions_and_deletion(): void
    {
        $account = $this->register();
        $other = $this->register(['email' => 'other@example.com']);
        $user = $this->payload($account)['user']['id'];
        $id = Uuid::v4();
        $send = fn(array $data, $session) => $this->post('/api/sync/photos', $data + [
            'userId' => $user, 'id' => $id,
        ], ['X-CSRF-Token' => $this->csrf($session)], $this->jar($session));
        $put = ['op' => 'put', 'revision' => 0, 'photo' => [
            'id' => $id, 'examType' => 'TYT', 'subjectId' => Uuid::v4(), 'note' => 'Soru',
            'mastered' => false, 'practiceCount' => 0, 'createdAt' => '2026-01-01T00:00:00Z',
            'blob' => self::JPEG, 'thumbBlob' => self::JPEG,
        ]];
        self::assertSame(403, $send($put, $other)->status());
        self::assertSame(422, $send(['photo' => ['blob' => 'bad'] + $put['photo']] + $put, $account)->status());
        self::assertSame(1, $this->payload($send($put, $account))['revision']);
        self::assertTrue($this->payload($send($put, $account))['conflict']);
        $get = ['op' => 'get'];
        self::assertSame(404, $send($get + ['userId' => $this->payload($other)['user']['id']], $other)->status());
        self::assertSame(self::JPEG, $this->payload($send($get, $account))['photo']['blob']);
        self::assertTrue($this->payload($send(['op' => 'delete'], $account))['removed']);
        self::assertTrue($this->payload($send($put, $account))['removed']);
        self::assertNull($this->payload($send($get, $account))['photo']);
    }
}
