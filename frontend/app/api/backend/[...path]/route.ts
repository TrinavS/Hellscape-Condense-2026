const backendOrigin = (process.env.BACKEND_API_URL || "http://127.0.0.1:6050").replace(/\/+$/, "");
const allowedRoutes = new Set(["api/auth", "api/drivers", "api/vehicle", "api/trip", "api/dashboard", "api/fatigue", "api/costing", "api/maintainance"]);

async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const route = path.slice(0, 2).join("/");
  if (!allowedRoutes.has(route)) return Response.json({ message: "Unknown backend route." }, { status: 404 });
  if (request.method !== "GET" && request.method !== "POST" && request.method !== "PATCH" && request.method !== "DELETE") {
    return Response.json({ message: "Method not allowed." }, { status: 405 });
  }

  const incoming = new URL(request.url);
  const trailingSlash = incoming.pathname.endsWith("/") ? "/" : "";
  const target = `${backendOrigin}/${path.join("/")}${trailingSlash}${incoming.search}`;
  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers: {
        ...(request.headers.get("content-type") ? { "Content-Type": request.headers.get("content-type")! } : {}),
        ...(request.headers.get("authorization") ? { Authorization: request.headers.get("authorization")! } : {}),
      },
      body: request.method === "POST" || request.method === "PATCH" ? await request.text() : undefined,
      cache: "no-store",
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { status: "failed", message: "Flask backend is unreachable. Start it on port 6050 and check its database configuration." },
      { status: 503 },
    );
  }
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
