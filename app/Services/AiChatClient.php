<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Thin wrapper over the configured chat LLM (Groq first, Gemini fallback)
 * for lightweight, synchronous, request-time helpers (autocomplete,
 * validation, short generation). Returns null when no provider is
 * configured so callers can degrade gracefully.
 */
class AiChatClient
{
    public const IMAGE_TRIES = 3;

    public function hasProvider(): bool
    {
        return (bool) (config('services.groq.api_key') || config('services.gemini.api_key'));
    }

    /**
     * Send a prompt and decode a JSON object reply.
     *
     * @return array<string, mixed>|null
     */
    public function json(string $prompt): ?array
    {
        $raw = $this->send($prompt, json: true);

        if ($raw === null) {
            return null;
        }

        $decoded = json_decode($raw, true);

        return is_array($decoded) ? $decoded : null;
    }

    /**
     * Send a prompt and return a plain-text reply (trimmed), or null.
     */
    public function text(string $prompt): ?string
    {
        $raw = $this->send($prompt, json: false);

        return $raw !== null && trim($raw) !== '' ? trim($raw) : null;
    }

    /**
     * Ask about one image and decode a JSON object reply, or null when the
     * service cannot answer.
     *
     * Groq answers in seconds but its free tier takes only a few photos a
     * minute (and none above 4 MB), so Gemini covers the rest.
     *
     * @return array<string, mixed>|null
     */
    public function readImage(string $prompt, string $absolutePath): ?array
    {
        if (! is_readable($absolutePath)) {
            return null;
        }

        try {
            // "High demand" refusals pass in seconds, and the caller's only
            // other option is to make a person wait for an administrator.
            $raw = retry(self::IMAGE_TRIES, fn (): string => $this->send($prompt, json: true, imagePath: $absolutePath)
                ?? throw new \RuntimeException('No answer'), 10_000);
        } catch (\Throwable $e) {
            Log::warning('AI image reading failed', ['exception' => class_basename($e)]);

            return null;
        }

        $decoded = json_decode($raw, true);

        return is_array($decoded) ? $decoded : null;
    }

    private function send(string $prompt, bool $json, ?string $imagePath = null): ?string
    {
        // Each provider gets its own guard: wrapping both together meant a
        // Groq timeout threw past the Gemini fallback, so the fallback only
        // ever ran when Groq returned cleanly but empty.
        foreach (['callGroq', 'callGemini'] as $provider) {
            try {
                $result = $this->{$provider}($prompt, $json, $imagePath);

                if ($result !== null) {
                    return $result;
                }
            } catch (\Throwable $e) {
                Log::warning('AI chat provider failed', [
                    'provider' => $provider,
                    // The message can carry the request URL, so log the type only.
                    'exception' => class_basename($e),
                ]);
            }
        }

        return null;
    }

    private function callGroq(string $prompt, bool $json, ?string $imagePath = null): ?string
    {
        $apiKey = config('services.groq.api_key');

        if (! $apiKey) {
            return null;
        }

        $payload = [
            'model' => config('services.groq.model'),
            'messages' => [['role' => 'user', 'content' => $prompt]],
            'temperature' => 0.3,
        ];

        if ($imagePath !== null) {
            $payload['model'] = config('services.groq.vision_model');
            $payload['temperature'] = 0;
            $payload['messages'][0]['content'] = [
                ['type' => 'text', 'text' => $prompt],
                ['type' => 'image_url', 'image_url' => [
                    'url' => 'data:'.$this->mimeType($imagePath).';base64,'.base64_encode((string) file_get_contents($imagePath)),
                ]],
            ];
        }

        if ($json) {
            $payload['response_format'] = ['type' => 'json_object'];
        }

        $response = Http::withToken($apiKey)
            ->connectTimeout((int) config('ai.http.connect_timeout'))
            ->timeout((int) config('ai.http.timeout'))
            ->post(config('services.groq.api_url'), $payload);

        return $response->successful() ? $response->json('choices.0.message.content') : null;
    }

    private function callGemini(string $prompt, bool $json, ?string $imagePath = null): ?string
    {
        $apiKey = config('services.gemini.api_key');

        if (! $apiKey) {
            return null;
        }

        $url = config('services.gemini.chat_url').'/'.config('services.gemini.chat_model').':generateContent';

        $payload = ['contents' => [['parts' => [['text' => $prompt]]]]];

        if ($imagePath !== null) {
            $payload['contents'][0]['parts'][] = ['inline_data' => [
                'mime_type' => $this->mimeType($imagePath),
                'data' => base64_encode((string) file_get_contents($imagePath)),
            ]];
        }

        if ($json) {
            $payload['generationConfig'] = ['responseMimeType' => 'application/json'];
        }

        // The key goes in a header, not the query string: a URL with the key
        // in it ends up in exception messages, logs and proxy access logs.
        $response = Http::withHeaders(['x-goog-api-key' => $apiKey])
            ->connectTimeout((int) config('ai.http.connect_timeout'))
            ->timeout((int) config($imagePath === null ? 'ai.http.timeout' : 'ai.http.image_timeout'))
            ->post($url, $payload);

        if ($response->failed()) {
            Log::warning('Gemini refused a request', ['status' => $response->status()]);
        }

        return $response->successful() ? $response->json('candidates.0.content.parts.0.text') : null;
    }

    private function mimeType(string $imagePath): string
    {
        return mime_content_type($imagePath) ?: 'image/jpeg';
    }
}
