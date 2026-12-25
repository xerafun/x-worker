# X-Worker

A lightweight, authenticated HTTP API relay running on Cloudflare Workers. Serves as the edge gateway component for [X-Data](https://github.com/xerafun/x-data).

## Features

- **Dual Routing**: Forward requests via the `X-Target-URL` header or the `?url=` query parameter.
- **Access Control**: Requires a configured `SECRET_KEY` (passed via `X-Proxy-Secret`) to prevent unauthorized use.
- **Domain Allowlist**: Restricts forwarding to approved HTTP/HTTPS target hosts defined in `src/index.js`.
- **CORS Support**: Handles `OPTIONS` preflight requests and appends CORS headers to responses.

## Deployment

### Wrangler CLI

```bash
npm install
npm run dev      # Local development
npm run deploy   # Deploy to Cloudflare Workers
```

### Cloudflare Dashboard

Connect this repository in **Cloudflare Dashboard → Workers & Pages → Create Application**, set the entry point to `src/index.js`, and configure the required `SECRET_KEY` environment variable.

## Configuration

Set the following secret/environment variable in your Cloudflare Worker settings (required):

| Variable | Description |
| :--- | :--- |
| `SECRET_KEY` | Shared secret validated against the `X-Proxy-Secret` request header. |

Requests without a valid `X-Proxy-Secret` header receive `401 Unauthorized`.

## Usage

### Header Mode (Recommended)

```bash
curl -H "X-Proxy-Secret: <your-secret>" \
     -H "X-Target-URL: https://api.example.com/v1/data" \
     "https://<your-worker>.workers.dev"
```

### Query Mode

```bash
curl -H "X-Proxy-Secret: <your-secret>" \
     "https://<your-worker>.workers.dev/?url=https://api.example.com/v1/data"
```

## License

[MIT](LICENSE)
