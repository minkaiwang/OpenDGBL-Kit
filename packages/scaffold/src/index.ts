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
