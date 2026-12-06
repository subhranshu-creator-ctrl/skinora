export interface UploadedImageInput {
  mimeType: string;
  base64Data: string;
}

export interface AnalysisObservation {
  area: string;
  observation: string;
  status: string;
}

export interface StructuredAnalysisResult {
  summary: string;
  observedCharacteristics: AnalysisObservation[];
  potentialConcerns: string[];
  personalisedRecommendations: string[];
  suggestedRoutine: {
    morning: string[];
    evening: string[];
    weekly: string[];
  };
  ingredientsToConsider: {
    name: string;
    purpose: string;
  }[];
  importantPrecautions: string[];
  limitations: string;
  modelUsed: string;
  generatedAt: string;
}

export interface RoutineStepDetail {
  step: string;
  productType: string;
  usageInstructions: string;
}

export interface RecommendationsResult {
  summary: string;
  morningSkincareRoutine: RoutineStepDetail[];
  nightSkincareRoutine: RoutineStepDetail[];
  weeklySkincareRoutine: RoutineStepDetail[];
  hairCareRoutine: RoutineStepDetail[];
  ingredientExplanations: {
    ingredient: string;
    benefit: string;
    suitableFor: string;
  }[];
  lifestyleTips: string[];
  precautions: string[];
  modelUsed: string;
  generatedAt: string;
}

export interface ChatMessageItem {
  role: "user" | "assistant";
  content: string;
}

export interface ChatResponseResult {
  reply: string;
  practicalSuggestions: string[];
  ingredientsMentioned: string[];
  disclaimer: string;
  modelUsed: string;
}

export interface CareProfileInput {
  skinType?: string;
  hairType?: string;
  concerns?: string[];
  ageRange?: string;
  environment?: string;
  lifestyle?: string;
  preferences?: string;
}
