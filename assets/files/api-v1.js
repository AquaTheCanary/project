const PROJECT_ID = "convexllc-project";
const TYPES = new Set(["canvas", "ready", "present"]);

function encodeValue(value) {
  if (value === null) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (value && typeof value === "object") return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k,v]) => [k, encodeValue(v)])) } };
  return { nullValue: null };
}
function decodeValue(value) {
  if (!value || typeof value !== "object") return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if (value.arrayValue) return (value.arrayValue.values || []).map(decodeValue);
  if (value.mapValue) return decodeFields(value.mapValue.fields || {});
  return null;
}
function decodeFields(fields) {
  return Object.fromEntries(Object.entries(fields || {}).map(([k,v]) => [k, decodeValue(v)]));
}
function response(data, status, origin) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Vary": "Origin"
  };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(data), { status, headers });
}
async function firestore(path, request, user, env, method = "GET", body) {
  const token = (request.headers.get("Authorization") || "").slice(7);
  const url = "https://firestore.googleapis.com/v1/projects/" + PROJECT_ID + "/databases/(default)/documents/" + path;
  const result = await fetch(url, {
    method,
    headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const data = await result.json().catch(() => ({}));
  if (!result.ok) {
    const message = data.error?.message || "Cloud database request failed.";
    const error = new Error(message);
    error.status = result.status;
    throw error;
  }
  return data;
}
function validId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(value);
}
function documentBody(data) {
  return { fields: Object.fromEntries(Object.entries(data).map(([k,v]) => [k, encodeValue(v)])) };
}
export async function handleApiV1(request, user, env) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin") || "";
  if (request.method === "OPTIONS") return response({}, 204, origin);
  if (url.pathname === "/api/v1/health" && (request.method === "GET" || request.method === "HEAD")) {
    return response({ service: "Project API", version: 1, status: "operational", timestamp: new Date().toISOString() }, 200, origin);
  }
  if (url.pathname === "/api/v1/me" && request.method === "GET") {
    return response({ uid: user.uid, email: user.email, emailVerified: user.emailVerified, disabled: user.disabled }, 200, origin);
  }
  if (!url.pathname.startsWith("/api/v1/projects")) return null;
  if (!user || !user.uid) return response({ error: "Sign in is required." }, 401, origin);

  const parts = url.pathname.split("/").filter(Boolean);
  const id = parts[3] || "";
  const base = "users/" + encodeURIComponent(user.uid) + "/projects";
  try {
    if (parts.length === 3 && request.method === "GET") {
      const type = url.searchParams.get("type");
      if (type && !TYPES.has(type)) return response({ error: "Unsupported project type." }, 400, origin);
      const query = {
        structuredQuery: {
          from: [{ collectionId: "projects" }],
          ...(type ? { where: { fieldFilter: { field: { fieldPath: "type" }, op: "EQUAL", value: encodeValue(type) } } } : {}),
          orderBy: [{ field: { fieldPath: "updatedAt" }, direction: "DESCENDING" }],
          limit: 100
        }
      };
      const token = (request.headers.get("Authorization") || "").slice(7);
      const result = await fetch("https://firestore.googleapis.com/v1/projects/" + PROJECT_ID + "/databases/(default)/documents/" + base + ":runQuery", {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(query)
      });
      const data = await result.json().catch(() => []);
      if (!result.ok) throw Object.assign(new Error(data.error?.message || "Could not list projects."), { status: result.status });
      const rows = (Array.isArray(data) ? data : []).filter(x => x.document).map(x => {
        const doc = x.document;
        return { id: doc.name.split("/").pop(), ...decodeFields(doc.fields) };
      });
      return response({ projects: rows }, 200, origin);
    }
    if (parts.length === 3 && request.method === "POST") {
      const body = await request.json().catch(() => null);
      if (!body || !validId(String(body.id || "")) || !TYPES.has(body.type) || typeof body.title !== "string" || !body.content || typeof body.content !== "object" || Array.isArray(body.content)) {
        return response({ error: "A valid id, product type, title and content object are required." }, 400, origin);
      }
      const data = {
        id: String(body.id), ownerUid: user.uid, type: body.type,
        title: body.title.slice(0, 160), content: body.content,
        metadata: body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata) ? body.metadata : {},
        updatedAt: new Date().toISOString()
      };
      let saved;
      try {
        saved = await firestore(base + "/" + encodeURIComponent(data.id), request, user, env, "PATCH", documentBody(data));
      } catch (error) {
        if (error.status !== 404) throw error;
        saved = await firestore(base + "?documentId=" + encodeURIComponent(data.id), request, user, env, "POST", documentBody(data));
      }
      return response({ project: { id: data.id, ...data }, updateTime: saved.updateTime || null }, 200, origin);
    }
    if (parts.length === 4 && validId(id) && request.method === "GET") {
      const doc = await firestore(base + "/" + encodeURIComponent(id), request, user, env);
      return response({ project: { id, ...decodeFields(doc.fields) } }, 200, origin);
    }
    if (parts.length === 4 && validId(id) && request.method === "DELETE") {
      await firestore(base + "/" + encodeURIComponent(id), request, user, env, "DELETE");
      return response({ ok: true, id }, 200, origin);
    }
    return response({ error: "Project API route not found." }, 404, origin);
  } catch (error) {
    if (error.status === 404 && parts.length === 4 && request.method === "GET") return response({ project: null }, 200, origin);
    const status = error.status === 404 ? 404 : error.status === 403 ? 403 : error.status === 400 ? 400 : 502;
    return response({ error: error.message || "Project API request failed." }, status, origin);
  }
}
