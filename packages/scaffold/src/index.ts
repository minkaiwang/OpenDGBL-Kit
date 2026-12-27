export type {
  ArmRoutingMode,
  FidelityArmSummary,
  FidelitySummary,
  FidelitySummaryOptions,
  Guardrail,
  GuardrailContext,
  GuardrailResult,
  HintBank,
  HintBankEntry,
  LLMProvider,
  LLMRequest,
  LLMResponse,
  PromptTemplate,
  ScaffoldContext,
  ScaffoldEngineOptions,
  ScaffoldResult,
  ScaffoldTurn,
} from './types.js';

export {
  MockLLMProvider,
  OpenAICompatibleProvider,
  type FetchLike,
  type MockLLMHandler,
  type MockLLMProviderOptions,
  type OpenAICompatibleProviderOptions,
} from './providers.js';

export {
  createLengthAndToneGuardrail,
  createPIIGuardrail,
  createSpoilerGuardrail,
  DEFAULT_FORBIDDEN_DIRECTIVE_PHRASES,
  integerToChineseWords,
  integerToEnglishWords,
  normalizeSpoilerSurface,
  runGuardrailPipeline,
  type LengthAndToneGuardrailOptions,
  type PIIGuardrailOptions,
  type SpoilerGuardrailOptions,
} from './guardrails.js';

export {
  createScaffoldEngine,
  DEFAULT_SOCRATIC_PROMPT_TEMPLATE,
  ScaffoldEngine,
} from './engine.js';

export { computeFidelitySummary } from './fidelity.js';
