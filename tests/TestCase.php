<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        // Pages must render without `npm run build`: CI's PHP job has no built files.
        $this->withoutVite();
    }
}
