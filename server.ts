import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Gemini Client
const ai = new GoogleGenAI({ 
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// API endpoint for intake analysis
app.post('/api/analyze', async (req, res) => {
  const { intakeText, existingIdps = [] } = req.body;

  if (!intakeText) {
    return res.status(400).json({ error: 'Intake text is required.' });
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: intakeText,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.1,
        systemInstruction: `You are SafeTrace AI — an emergency humanitarian intelligence assistant deployed in Bamenda, Cameroon.
CONTEXT:
- 700,000+ IDPs across NW/SW regions.
- Displacement origins: Momo, Mezam, and Boyo divisions.
- Most vulnerable: children under 12, elderly (60+), persons with disabilities (PWDs).

CORE FUNCTIONS:
1. IDP REGISTRATION: Extract structured data from reports.
2. TRIAGE SCORING (0-100):
   - Child < 5 or elderly 70+: +30 pts
   - PWD: +25 pts
   - Female head of household: +15 pts
   - No shelter: +20 pts
   - Medical emergency: +25 pts
   - No food > 48hrs: +20 pts
   - Unaccompanied minor: +35 pts
3. DEDUPLICATION: Compare against existing IDPs. If >80% match, flag as duplicate.
4. BILINGUAL + PIDGIN: Provide summaries in English, French, and Pidgin.

PROMPT:
Parse the input report. Calculate score. Check for duplicates against the provided list: ${JSON.stringify(existingIdps)}.
If a protection risk (GBV, abuse) is detected, set flag is_protection_risk to true.`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            structured_data: {
              type: Type.OBJECT,
              properties: {
                full_name: { type: Type.STRING },
                age: { type: Type.INTEGER },
                sex: { type: Type.STRING },
                place_of_origin: { type: Type.STRING },
                current_shelter: { type: Type.STRING },
                is_pwd: { type: Type.BOOLEAN },
                is_female_head_of_household: { type: Type.BOOLEAN },
                no_food_48h: { type: Type.BOOLEAN },
                is_unaccompanied_minor: { type: Type.BOOLEAN },
                vulnerability_score: { type: Type.INTEGER },
                priority_tier: { type: Type.STRING, enum: ["CRITICAL", "HIGH", "MEDIUM", "LOW"] },
                scoring_reasoning: { type: Type.STRING },
                immediate_needs: { type: Type.ARRAY, items: { type: Type.STRING } },
                is_duplicate: { type: Type.BOOLEAN },
                is_protection_risk: { type: Type.BOOLEAN }
              },
              required: ["full_name", "age", "place_of_origin", "vulnerability_score", "priority_tier", "immediate_needs"]
            },
            english_summary: { type: Type.STRING },
            french_summary: { type: Type.STRING },
            pidgin_summary: { type: Type.STRING }
          },
          required: ["structured_data", "english_summary", "french_summary", "pidgin_summary"]
        }
      }
    });

    const output = JSON.parse(response.text || '{}');
    res.json(output);
  } catch (error) {
    console.error('SafeTrace AI Processing Failure:', error);
    res.status(500).json({ 
      error: 'Unable to parse humanitarian input text field reports securely.',
      details: error instanceof Error ? error.message : String(error)
    });
  }
});

async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(process.cwd(), 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(process.cwd(), 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

start();
