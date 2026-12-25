import { Type, type Schema } from "@google/genai";
import { AiServiceError, generateWithVerifiedModel } from "@/lib/ai/gemini";
import {
  ASSISTANT_SYSTEM_INSTRUCTION,
  HAIR_ANALYSIS_SYSTEM_INSTRUCTION,
  RECOMMENDATIONS_SYSTEM_INSTRUCTION,
  SKIN_ANALYSIS_SYSTEM_INSTRUCTION,
} from "@/lib/ai/prompts";
import type {
  CareProfileInput,
  ChatMessageItem,
  ChatResponseResult,
  RecommendationsResult,
  StructuredAnalysisResult,
  UploadedImageInput,
} from "@/lib/ai/types";

const ANALYSIS_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    observedCharacteristics: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          area: { type: Type.STRING },
          observation: { type: Type.STRING },
          status: { type: Type.STRING },
        },
        required: ["area", "observation", "status"],
      },
    },
    potentialConcerns: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    personalisedRecommendations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    suggestedRoutine: {
      type: Type.OBJECT,
      properties: {
        morning: { type: Type.ARRAY, items: { type: Type.STRING } },
        evening: { type: Type.ARRAY, items: { type: Type.STRING } },
        weekly: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ["morning", "evening", "weekly"],
    },
    ingredientsToConsider: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          purpose: { type: Type.STRING },
        },
        required: ["name", "purpose"],
      },
    },
    importantPrecautions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    limitations: { type: Type.STRING },
  },
  required: [
    "summary",
    "observedCharacteristics",
    "potentialConcerns",
    "personalisedRecommendations",
    "suggestedRoutine",
    "ingredientsToConsider",
    "importantPrecautions",
    "limitations",
  ],
};

const RECOMMENDATIONS_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    morningSkincareRoutine: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          step: { type: Type.STRING },
          productType: { type: Type.STRING },
          usageInstructions: { type: Type.STRING },
        },
        required: ["step", "productType", "usageInstructions"],
      },
    },
    nightSkincareRoutine: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          step: { type: Type.STRING },
          productType: { type: Type.STRING },
          usageInstructions: { type: Type.STRING },
        },
        required: ["step", "productType", "usageInstructions"],
      },
    },
    weeklySkincareRoutine: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          step: { type: Type.STRING },
          productType: { type: Type.STRING },
          usageInstructions: { type: Type.STRING },
        },
        required: ["step", "productType", "usageInstructions"],
      },
    },
    hairCareRoutine: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          step: { type: Type.STRING },
          productType: { type: Type.STRING },
          usageInstructions: { type: Type.STRING },
        },
        required: ["step", "productType", "usageInstructions"],
      },
    },
    ingredientExplanations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          ingredient: { type: Type.STRING },
          benefit: { type: Type.STRING },
          suitableFor: { type: Type.STRING },
        },
        required: ["ingredient", "benefit", "suitableFor"],
      },
    },
    lifestyleTips: { type: Type.ARRAY, items: { type: Type.STRING } },
    precautions: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    "summary",
    "morningSkincareRoutine",
    "nightSkincareRoutine",
    "weeklySkincareRoutine",
    "hairCareRoutine",
    "ingredientExplanations",
    "lifestyleTips",
    "precautions",
  ],
};

const CHAT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    practicalSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
    ingredientsMentioned: { type: Type.ARRAY, items: { type: Type.STRING } },
    disclaimer: { type: Type.STRING },
  },
  required: ["reply", "practicalSuggestions", "ingredientsMentioned", "disclaimer"],
};

function parseStructuredJson<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new AiServiceError(
      "AI returned an unexpected response format. Please retry.",
      502,
      "PARSE_ERROR"
    );
  }
}

function buildProfileContextText(profile?: CareProfileInput): string {
  if (!profile) return "No additional user profile context provided.";
  const lines: string[] = [];
  if (profile.skinType) lines.push(`Skin type: ${profile.skinType}`);
  if (profile.hairType) lines.push(`Hair type: ${profile.hairType}`);
  if (profile.concerns?.length) {
    lines.push(`User concerns: ${profile.concerns.join(", ")}`);
  }
  if (profile.ageRange) {
    lines.push(`Voluntary age range: ${profile.ageRange}`);
  }
  if (profile.environment) {
    lines.push(`Environment/climate: ${profile.environment}`);
  }
  if (profile.lifestyle) {
    lines.push(`Lifestyle factors: ${profile.lifestyle}`);
  }
  if (profile.preferences) {
    lines.push(`User preferences: ${profile.preferences}`);
  }
  return lines.length > 0
    ? lines.join("\n")
    : "No additional user profile context provided.";
}

export async function runSkinAnalysis(
  image: UploadedImageInput,
  profile?: CareProfileInput
): Promise<StructuredAnalysisResult> {
  const contextText = buildProfileContextText(profile);
  const { text, modelUsed } = await generateWithVerifiedModel({
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: image.mimeType,
              data: image.base64Data,
            },
          },
          {
            text: `Analyse this facial skin photograph for visible cosmetic skin characteristics (such as hydration, dryness, oiliness, redness, pigmentation, acne-related blemishes, and surface texture).
User context:
${contextText}

Provide all 8 structured fields clearly, calmly, and without making any medical diagnosis.`,
          },
        ],
      },
    ],
    config: {
      systemInstruction: SKIN_ANALYSIS_SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseSchema: ANALYSIS_RESPONSE_SCHEMA,
      temperature: 0.3,
    },
  });

  const parsed = parseStructuredJson<
    Omit<StructuredAnalysisResult, "modelUsed" | "generatedAt">
  >(text);

  return {
    ...parsed,
    modelUsed,
    generatedAt: new Date().toISOString(),
  };
}

export async function runHairAnalysis(
  images: UploadedImageInput[],
  profile?: CareProfileInput
): Promise<StructuredAnalysisResult> {
  const contextText = buildProfileContextText(profile);
  const imageParts = images.map((img) => ({
    inlineData: {
      mimeType: img.mimeType,
      data: img.base64Data,
    },
  }));

  const { text, modelUsed } = await generateWithVerifiedModel({
    contents: [
      {
        role: "user",
        parts: [
          ...imageParts,
          {
            text: `Analyse the uploaded hair and/or scalp photograph(s) for visible characteristics (such as dryness, frizz, visible dandruff/flaking, scalp oiliness or redness, strand texture, and density or thinning appearance).
User context:
${contextText}

Provide all 8 structured fields clearly, calmly, and without making any medical diagnosis.`,
          },
        ],
      },
    ],
    config: {
      systemInstruction: HAIR_ANALYSIS_SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseSchema: ANALYSIS_RESPONSE_SCHEMA,
      temperature: 0.3,
    },
  });

  const parsed = parseStructuredJson<
    Omit<StructuredAnalysisResult, "modelUsed" | "generatedAt">
  >(text);

  return {
    ...parsed,
    modelUsed,
    generatedAt: new Date().toISOString(),
  };
}

export async function runRecommendations(input: {
  profile: CareProfileInput;
  previousSkinSummary?: string;
  previousHairSummary?: string;
}): Promise<RecommendationsResult> {
  const contextText = buildProfileContextText(input.profile);
  const analysisContext = [
    input.previousSkinSummary
      ? `Previous skin analysis summary: ${input.previousSkinSummary}`
      : "",
    input.previousHairSummary
      ? `Previous hair analysis summary: ${input.previousHairSummary}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const { text, modelUsed } = await generateWithVerifiedModel({
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Generate personalised skin and hair care routines, product usage instructions, and ingredient explanations for this user profile:

${contextText}

${analysisContext || "No prior image analyses supplied."}

Include distinct morning skincare, night skincare, weekly skincare, and hair-care routines with step-by-step usage instructions and ingredient explanations.`,
          },
        ],
      },
    ],
    config: {
      systemInstruction: RECOMMENDATIONS_SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseSchema: RECOMMENDATIONS_RESPONSE_SCHEMA,
      temperature: 0.4,
    },
  });

  const parsed = parseStructuredJson<
    Omit<RecommendationsResult, "modelUsed" | "generatedAt">
  >(text);

  return {
    ...parsed,
    modelUsed,
    generatedAt: new Date().toISOString(),
  };
}

export async function runAssistantChat(input: {
  message: string;
  history: ChatMessageItem[];
  authorizedContext?: {
    skinSummary?: string;
    hairSummary?: string;
    profile?: CareProfileInput;
  };
}): Promise<ChatResponseResult> {
  const contextPieces: string[] = [];
  if (input.authorizedContext?.profile) {
    contextPieces.push(
      `Authorized user profile:\n${buildProfileContextText(
        input.authorizedContext.profile
      )}`
    );
  }
  if (input.authorizedContext?.skinSummary) {
    contextPieces.push(
      `Authorized latest skin analysis summary: ${input.authorizedContext.skinSummary}`
    );
  }
  if (input.authorizedContext?.hairSummary) {
    contextPieces.push(
      `Authorized latest hair analysis summary: ${input.authorizedContext.hairSummary}`
    );
  }

  const formattedHistory =
    input.history.length > 0
      ? input.history
          .map(
            (m) =>
              `${m.role === "user" ? "User" : "SKINBEAUTY4U Companion"}: ${m.content}`
          )
          .join("\n")
      : "No prior messages in this session.";

  const { text, modelUsed } = await generateWithVerifiedModel({
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `${contextPieces.length ? contextPieces.join("\n\n") + "\n\n" : ""}Recent conversation history:
${formattedHistory}

Current user question:
${input.message}`,
          },
        ],
      },
    ],
    config: {
      systemInstruction: ASSISTANT_SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseSchema: CHAT_RESPONSE_SCHEMA,
      temperature: 0.4,
    },
  });

  const parsed = parseStructuredJson<Omit<ChatResponseResult, "modelUsed">>(
    text
  );

  return {
    ...parsed,
    modelUsed,
  };
}
