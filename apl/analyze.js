export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método não permitido. Usa POST." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: "Variável GEMINI_API_KEY não configurada na Vercel.",
    });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const mode = body.mode || "analisar";
    const topics = Array.isArray(body.topics) ? body.topics : [];
    const participants = Array.isArray(body.participants) ? body.participants : [];

    if (messages.length === 0) {
      return res.status(400).json({
        error: "Nenhuma mensagem enviada para análise.",
      });
    }

    const formattedChat = messages
      .slice(-300)
      .map((m) => {
        const sender = m.sender || m.author || "Participante";
        const text = m.text || m.message || "";
        const time = m.time || m.timestamp || "";
        return time ? `[${time}] ${sender}:${text}` : `${sender}: ${text}`;
      })
      .join("\n");

    const prompt = `
Analisa a conversa abaixo no modo "${mode}".
Participantes: ${participants.join(", ") || "Não especificados"}
Tópicos solicitados: ${topics.join(", ") || "Geral"}

Responde APENAS com um objeto JSON válido (sem blocos \`\`\`json e sem texto extra fora do JSON).
Usa uma estrutura clara e útil com campos como:
- "resumo": string com um resumo direto e natural da conversa
- "nivel_cringe": número de 0 a 100
- "veredito": string curta com o diagnóstico principal
- "pontos": array de strings com observações objetivas sobre reciprocidade, tom, indiretas ou dinâmica
- "sugestoes": array de strings com sugestões práticas de resposta ou próximos passos (quando aplicável)

Conversa:
${formattedChat}
`.trim();

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: {
            temperature: 0.7,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || "Erro ao consultar a API do Gemini.",
      });
    }

    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    if (!cleaned) {
      return res.status(502).json({
        error: "A IA retornou uma resposta vazia.",
      });
    }

    const parsed = JSON.parse(cleaned);

    return res.status(200).json({
      ok: true,
      analyzedCount: messages.length,
      result: parsed,
    });
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Falha ao processar a análise no servidor.",
    });
  }
}
