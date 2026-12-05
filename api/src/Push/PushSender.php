<?php

declare(strict_types=1);

namespace Kocluk\Api\Push;

/**
 * Delivers one payload-less push. The scheduler depends on this interface so
 * tests can use a fake sender and never touch the network.
 */
interface PushSender
{
    public function send(string $endpoint): PushSendResult;
}
