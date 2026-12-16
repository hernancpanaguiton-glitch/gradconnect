<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    // NOTE: hosted model names get retired. If match scoring starts returning
    // 404s, list the live models (Groq: GET /openai/v1/models, Gemini: GET
    // /v1beta/models) and update these — the previous defaults,
    // llama-3.3-70b-versatile and gemini-2.5-flash, were both retired.
    'groq' => [
        'api_key' => env('GROQ_API_KEY'),
        'model' => env('GROQ_MODEL', 'openai/gpt-oss-120b'),
        // Reads ID photos; must be a model that accepts images.
        'vision_model' => env('GROQ_VISION_MODEL', 'qwen/qwen3.8-27b'),
        'api_url' => 'https://api.groq.com/openai/v1/chat/completions',
    ],

    'gemini' => [
        'api_key' => env('GEMINI_API_KEY'),
        'chat_model' => env('GEMINI_CHAT_MODEL', 'gemini-3.6-flash'),
        'embedding_model' => env('GEMINI_EMBEDDING_MODEL', 'gemini-embedding-001'),
        'chat_url' => 'https://generativelanguage.googleapis.com/v1beta/models',
        'embedding_url' => 'https://generativelanguage.googleapis.com/v1beta/models',
    ],

    'jina' => [
        'api_key' => env('JINA_API_KEY'),
        'model' => env('JINA_EMBEDDING_MODEL', 'jina-embeddings-v3'),
        'api_url' => 'https://api.jina.ai/v1/embeddings',
    ],

    // Self-hosted embeddings (AI_EMBEDDING_PROVIDER=ollama). No key: the
    // server runs beside the app and is not reachable from outside.
    'ollama' => [
        'url' => env('OLLAMA_URL', 'http://ollama:11434'),
        'embedding_model' => env('OLLAMA_EMBEDDING_MODEL', 'nomic-embed-text'),
        'embedding_prefix' => env('OLLAMA_EMBEDDING_PREFIX', 'search_document: '),
    ],

];
