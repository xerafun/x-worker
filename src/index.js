/**
 * X-Worker - Lightweight authenticated HTTP API relay on Cloudflare Workers
 *
 * Supported forwarding modes:
 * 1. Header mode: pass X-Target-URL: https://target-api.com/path
 * 2. Query mode: request https://worker.domain.com/?url=https://target-api.com/path
 */

export default {
  async fetch(request, env, ctx) {
    // 1. Handle CORS preflight requests (OPTIONS)
    if (request.method === "OPTIONS") {
      return handleCors();
    }

    const url = new URL(request.url);

    // 2. Resolve target URL: prefer X-Target-URL header, fall back to ?url= query parameter
    let targetUrlStr = request.headers.get("X-Target-URL") || url.searchParams.get("url");

    // Return service status and usage info when hitting root with no target URL
    if (!targetUrlStr) {
      if (url.pathname === "/" || url.pathname === "") {
        return new Response(
          JSON.stringify(
            {
              service: "X-Worker",
              status: "ok",
              description: "Cloudflare Worker HTTP API Relay",
              usage: {
                via_header: "Add 'X-Target-URL: https://target-api.com/path' to headers",
                via_query: `${url.origin}/?url=https://target-api.com/path`
              },
              example: `${url.origin}/?url=https://api.example.com/v1/data`
            },
            null,
            2
          ),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              ...corsHeaders()
            }
          }
        );
      }
      return new Response(
        JSON.stringify({ error: "Missing target URL (X-Target-URL header or ?url= query parameter required)" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders() }
        }
      );
    }

    // 3. Enforce required SECRET_KEY authentication (prevents unauthorized open-relay abuse)
    if (!env || !env.SECRET_KEY) {
      return new Response(
        JSON.stringify({ error: "Server Configuration Error: SECRET_KEY not configured on Worker" }),
        { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders() } }
      );
    }
    const clientSecret = request.headers.get("X-Proxy-Secret");
    if (clientSecret !== env.SECRET_KEY) {
      return new Response(
        JSON.stringify({ error: "Unauthorized: Invalid or missing X-Proxy-Secret" }),
        { status: 401, headers: { "Content-Type": "application/json", ...corsHeaders() } }
      );
    }

    // 4. Validate target URL format and allowlist
    let targetUrl;
    try {
      targetUrl = new URL(targetUrlStr);
    } catch (e) {
      return new Response(
        JSON.stringify({ error: `Invalid Target URL: ${targetUrlStr}` }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders() } }
      );
    }

    // Restrict protocols to http and https only
    if (!["http:", "https:"].includes(targetUrl.protocol)) {
      return new Response(
        JSON.stringify({ error: `Forbidden protocol: ${targetUrl.protocol}` }),
        { status: 403, headers: { "Content-Type": "application/json", ...corsHeaders() } }
      );
    }

    // Domain allowlist: only permit approved upstream domains to prevent SSRF and open-relay abuse
    const ALLOWED_DOMAINS = [
      "eastmoney.com",
      "sina.com.cn",
      "sinajs.cn",
      "tencent.com",
      "gtimg.cn",
      "163.com",
      "cninfo.com.cn",
      "sse.com.cn",
      "szse.cn",
      "cls.cn",
      "akshare.xyz",
      "chinabond.com.cn",
      "chinamoney.com.cn",
      "csindex.com.cn",
      "xueqiu.com",
      "yahoo.com",
      "treasury.gov",
      "krx.co.kr"
    ];
    const hostname = targetUrl.hostname.toLowerCase();
    const isDomainAllowed = ALLOWED_DOMAINS.some(
      domain => hostname === domain || hostname.endsWith("." + domain)
    );

    if (!isDomainAllowed) {
      return new Response(
        JSON.stringify({ error: `Forbidden target domain: ${hostname}. Only approved upstream domains are permitted.` }),
        { status: 403, headers: { "Content-Type": "application/json", ...corsHeaders() } }
      );
    }

    // 5. Copy and sanitize request headers (strip Cloudflare/relay-internal headers)
    const newHeaders = new Headers();
    for (const [key, value] of request.headers.entries()) {
      const lowerKey = key.toLowerCase();
      if (
        !lowerKey.startsWith("cf-") &&
        !lowerKey.startsWith("x-real-") &&
        lowerKey !== "x-target-url" &&
        lowerKey !== "x-proxy-secret" &&
        lowerKey !== "host"
      ) {
        newHeaders.set(key, value);
      }
    }

    // Set default User-Agent and Referer headers if not provided
    if (!newHeaders.has("user-agent")) {
      newHeaders.set(
        "User-Agent",
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      );
    }
    if (!newHeaders.has("referer")) {
      newHeaders.set("Referer", `${targetUrl.protocol}//${targetUrl.hostname}/`);
    }

    // 6. Build and send upstream HTTP request
    try {
      const fetchOptions = {
        method: request.method,
        headers: newHeaders,
        redirect: "follow"
      };

      // Forward request body for methods other than GET and HEAD
      if (!["GET", "HEAD"].includes(request.method.toUpperCase())) {
        fetchOptions.body = request.body;
      }

      const response = await fetch(targetUrl.toString(), fetchOptions);

      // 7. Build response with CORS headers
      const responseHeaders = new Headers(response.headers);
      Object.entries(corsHeaders()).forEach(([k, v]) => responseHeaders.set(k, v));

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: `Proxy Request Failed: ${err.message}` }),
        { status: 502, headers: { "Content-Type": "application/json", ...corsHeaders() } }
      );
    }
  }
};

/**
 * Build CORS response headers
 */
function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS, HEAD",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Target-URL, X-Proxy-Secret, User-Agent"
  };
}

/**
 * Handle OPTIONS preflight requests
 */
function handleCors() {
  return new Response(null, {
    status: 204,
    headers: corsHeaders()
  });
}
