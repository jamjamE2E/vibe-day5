// 회사규정 챗봇: 질문 → 임베딩 → 비슷한 규정 3개 검색 → Gemini가 그 규정만 근거로 답변
// 로그인한 사용자만 호출할 수 있다. 필요한 비밀값: GEMINI_API_KEY
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const EMBED_MODEL = "gemini-embedding-001";
const CHAT_MODEL = "gemini-3.5-flash-lite";
const GEMINI = "https://generativelanguage.googleapis.com/v1beta/models";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: cors });

async function gemini(path: string, body: unknown, key: string) {
  const res = await fetch(`${GEMINI}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  return res.json();
}

async function embedQuery(text: string, key: string): Promise<number[]> {
  const r = await gemini(`${EMBED_MODEL}:embedContent`, {
    content: { parts: [{ text }] },
    taskType: "RETRIEVAL_QUERY",
    outputDimensionality: 768,
  }, key);
  const v: number[] = r.embedding.values;
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return json({ error: "GEMINI_API_KEY 비밀값이 없습니다." }, 500);

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // 로그인한 사용자인지 확인 (공개 키만으로는 사용 불가)
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return json({ error: "로그인이 필요합니다." }, 401);

  const { question, history = [] } = await req.json().catch(() => ({}));
  if (typeof question !== "string" || !question.trim()) {
    return json({ error: "질문을 입력하세요." }, 400);
  }
  if (question.length > 500) return json({ error: "질문은 500자 이내로 입력하세요." }, 400);

  try {
    const { data: rules, error } = await db.rpc("match_data", {
      query_embedding: JSON.stringify(await embedQuery(question, key)),
      match_count: 3,
    });
    if (error) throw new Error(error.message);

    const context = rules
      .map((r: any) => `[${r.category} / ${r.title}]\n${r.content}`)
      .join("\n\n");

    // 최근 대화 6개까지만 이어서 보냄
    const turns = (Array.isArray(history) ? history : []).slice(-6)
      .filter((h: any) => (h?.role === "user" || h?.role === "model") && typeof h?.text === "string")
      .map((h: any) => ({ role: h.role, parts: [{ text: h.text.slice(0, 1000) }] }));

    const r = await gemini(`${CHAT_MODEL}:generateContent`, {
      systemInstruction: {
        parts: [{
          text:
            "당신은 회사 규정 안내 챗봇입니다. 아래 [참고 규정]에 적힌 내용만 근거로 한국어로 짧고 정확하게 답하세요. " +
            "답변에 근거가 된 규정 이름을 「규정명」 형태로 밝히세요. " +
            "참고 규정에 답이 없으면 추측하지 말고 '등록된 규정에서 찾을 수 없습니다'라고 답하세요.\n\n" +
            "[참고 규정]\n" + context,
        }],
      },
      contents: [...turns, { role: "user", parts: [{ text: question }] }],
      generationConfig: { temperature: 0.2 },
    }, key);

    const answer = r.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ||
      "답변을 만들지 못했습니다.";

    return json({
      answer,
      sources: rules.map((r: any) => ({
        id: r.id, title: r.title, category: r.category,
        similarity: Math.round(r.similarity * 100) / 100,
      })),
    });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
