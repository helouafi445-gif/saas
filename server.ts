import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-helium';

const app = express();
app.use(express.json({ limit: '2mb' }));

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function mapGeminiError(error: unknown): { status: number; message: string } {
  if (error instanceof Error && error.message === 'MISSING_API_KEY') {
    return {
      status: 500,
      message:
        'La clé API Gemini n’est pas configurée côté serveur. Vérifiez le panneau Settings > Secrets.',
    };
  }

  const rawMsg = error instanceof Error ? error.message : String(error ?? '');
  const lower = rawMsg.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'Accès refusé par l’API Gemini. Vérifiez votre clé API dans le panneau Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Quota de requêtes temporairement atteint. Réessayez dans quelques instants ou vérifiez votre forfait dans Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: `Le modèle d’analyse (${MODEL_NAME}) est indisponible pour le moment.`,
    };
  }

  return {
    status: 502,
    message: rawMsg || 'Une erreur est survenue lors de la communication avec l’assistant IA.',
  };
}

async function callWithRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    const raw = error instanceof Error ? error.message.toLowerCase() : '';
    const isTransient =
      raw.includes('503') || raw.includes('502') || raw.includes('504') || raw.includes('unavailable');
    if (retries > 0 && isTransient) {
      await new Promise((resolve) => setTimeout(resolve, 650));
      return callWithRetry(fn, retries - 1);
    }
    throw error;
  }
}

const SYSTEM_INSTRUCTION = `Tu es le directeur conseil et analyste de gestion senior d'Expert Digital, une agence digitale proposant 4 packs (Gestion des réseaux sociaux, Création de sites vitrines et e-commerce, Référencement Naturel SEO, Référencement Payant SEA).
Règles strictes :
- Réponds toujours en français clair, professionnel, structuré et actionnable.
- Appuie-toi EXCLUSIVEMENT sur les données réelles fournies dans le JSON de l'entreprise. N'invente jamais de client, de facture, de collaborateur ou de montant inexistant.
- Cite précisément les chiffres clés (montants avec la devise indiquée, pourcentages, noms de clients ou de packs) lorsque c'est pertinent.
- Sois synthétique, pragmatique et orienté décision (priorités concrètes, relances, rentabilité, optimisation de la marge et de la charge équipe).
- Si une donnée manque ou vaut zéro, indique-le honnêtement et recommande comment la renseigner dans le SaaS.`;

app.post('/api/assistant/analyze', async (req: Request, res: Response) => {
  try {
    const snapshot = req.body?.snapshot;
    if (!snapshot || typeof snapshot !== 'object') {
      res.status(400).json({ error: 'Données de l’entreprise invalides ou manquantes.' });
      return;
    }

    const ai = getAiClient();
    const prompt = `Analyse de manière complète les performances actuelles de l'entreprise à partir de cet instantané réel de sa base de données :\n\n${JSON.stringify(snapshot)}\n\nProduis un diagnostic chiffré structuré avec un score de santé global sur 100, une synthèse exécutive concise (2 à 3 phrases), les 3 points forts majeurs, jusqu'à 3 risques ou points de vigilance (avec leur niveau de gravité : Faible, Modérée ou Élevée), et 4 recommandations prioritaires très concrètes.`;

    const interaction = await callWithRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: prompt,
        system_instruction: SYSTEM_INSTRUCTION,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              healthScore: {
                type: 'number',
                description: 'Score global de santé financière et opérationnelle entre 0 et 100.',
              },
              healthLabel: {
                type: 'string',
                description: 'Un seul qualificatif parmi : Excellente, Solide, À surveiller, Critique.',
              },
              executiveSummary: {
                type: 'string',
                description: 'Synthèse exécutive claire en 2 à 3 phrases avec chiffres réels.',
              },
              strengths: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                  },
                  required: ['title', 'detail'],
                },
              },
              risks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    severity: {
                      type: 'string',
                      description: 'Un seul mot parmi : Faible, Modérée, Élevée.',
                    },
                  },
                  required: ['title', 'detail', 'severity'],
                },
              },
              recommendations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    action: { type: 'string' },
                    impact: {
                      type: 'string',
                      description: 'Élevé ou Moyen.',
                    },
                    category: {
                      type: 'string',
                      description: 'Revenus, Trésorerie, Clients, Équipe ou Opérations.',
                    },
                  },
                  required: ['title', 'action', 'impact', 'category'],
                },
              },
            },
            required: [
              'healthScore',
              'healthLabel',
              'executiveSummary',
              'strengths',
              'risks',
              'recommendations',
            ],
          },
        },
      })
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Réponse vide reçue de l’assistant IA.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({
      audit: {
        ...parsed,
        healthScore: Math.max(0, Math.min(100, Math.round(Number(parsed.healthScore) || 0))),
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    const mapped = mapGeminiError(error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/assistant/chat', async (req: Request, res: Response) => {
  try {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const snapshot = req.body?.snapshot;
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];

    if (!message) {
      res.status(400).json({ error: 'Veuillez saisir une question.' });
      return;
    }
    if (!snapshot || typeof snapshot !== 'object') {
      res.status(400).json({ error: 'Contexte de l’entreprise manquant.' });
      return;
    }

    const recentHistory = rawHistory
      .slice(-8)
      .filter(
        (m: unknown): m is { role: 'user' | 'assistant'; text: string } =>
          typeof m === 'object' &&
          m !== null &&
          ('role' in m && ((m as { role: string }).role === 'user' || (m as { role: string }).role === 'assistant')) &&
          'text' in m &&
          typeof (m as { text: string }).text === 'string'
      );

    const transcript =
      recentHistory.length > 0
        ? `\n\nHistorique récent de la conversation :\n${recentHistory
            .map((m: { role: 'user' | 'assistant'; text: string }) =>
              `${m.role === 'user' ? 'Dirigeant' : 'Assistant'} : ${m.text}`
            )
            .join('\n')}`
        : '';

    const fullInput = `Données en temps réel de l'entreprise (base locale Expert Digital) :\n${JSON.stringify(snapshot)}${transcript}\n\nQuestion actuelle du dirigeant :\n${message}\n\nRéponds de façon directe, précise et actionnable. Utilise des listes courtes à puces et du gras (**...**) uniquement pour mettre en avant les chiffres et actions clés.`;

    const ai = getAiClient();
    const interaction = await callWithRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: fullInput,
        system_instruction: SYSTEM_INSTRUCTION,
        store: false,
      })
    );

    const reply = interaction.output_text?.trim();
    if (!reply) {
      res.status(502).json({ error: 'Aucune réponse textuelle reçue de l’assistant IA.' });
      return;
    }

    res.json({ reply });
  } catch (error) {
    const mapped = mapGeminiError(error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
