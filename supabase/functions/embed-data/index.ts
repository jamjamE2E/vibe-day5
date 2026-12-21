// data 테이블에서 embedding이 비어 있는 규정을 찾아
// Gemini 임베딩(768차원)을 만들어 저장한다.
// 필요한 비밀값: GEMINI_API_KEY (Supabase → Edge Functions → Secrets)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = "gemini-embedding-001";
const DIM = 768;

async function embed(text: string, apiKey: string): Promise<number[]> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:embedContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        content: { parts: [{ text }] },
        taskType: "RETRIEVAL_DOCUMENT",
        outputDimensionality: DIM,
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  const values: number[] = (await res.json()).embedding.values;
  // 3072차원이 아닌 출력은 정규화해서 써야 코사인 유사도가 정확하다
  const norm = Math.hypot(...values);
  return values.map((v) => v / norm);
}

Deno.serve(async () => {
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    return Response.json({ error: "GEMINI_API_KEY 비밀값이 없습니다." }, { status: 500 });
  }

  // 서버 안에서만 쓰는 service role 키 → RLS와 상관없이 전체 규정을 처리
  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: rows, error } = await db
    .from("data")
    .select("id, title, content")
    .is("embedding", null)
    .order("id");
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const done: number[] = [];
  const failed: { id: number; error: string }[] = [];
  for (const row of rows) {
    try {
      const vec = await embed(`${row.title}\n${row.content ?? ""}`, apiKey);
      const { error: upErr } = await db
        .from("data")
        .update({ embedding: JSON.stringify(vec) })
        .eq("id", row.id);
      if (upErr) throw new Error(upErr.message);
      done.push(row.id);
    } catch (e) {
      failed.push({ id: row.id, error: String(e) });
    }
  }

  return Response.json({ embedded: done, failed });
});
