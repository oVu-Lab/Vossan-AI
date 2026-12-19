# Graph Report - Vossan-AI  (2026-12-19)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 5719 nodes · 17116 edges · 171 communities (128 shown, 43 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 703 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `74f6ce08`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Community 0
- Community 1
- Community 2
- Community 3
- Community 4
- Community 5
- Community 6
- Community 7
- Community 8
- Community 9
- Community 10
- Community 11
- Community 12
- Community 13
- Community 14
- Community 15
- Community 16
- Community 17
- Community 18
- Community 19
- Community 20
- Community 21
- Community 22
- Community 23
- Community 24
- Community 25
- Community 26
- Community 27
- Community 28
- Community 29
- Community 30
- Community 31
- Community 32
- Community 33
- Community 34
- Community 35
- Community 36
- Community 37
- Community 38
- Community 39
- Community 40
- Community 41
- Community 42
- Community 43
- Community 44
- Community 45
- Community 46
- Community 47
- Community 48
- Community 49
- Community 50
- Community 51
- Community 52
- Community 53
- Community 54
- Community 55
- Community 56
- Community 57
- Community 58
- Community 59
- Community 60
- Community 61
- Community 62
- Community 63
- Community 64
- Community 65
- Community 66
- Community 67
- Community 68
- Community 69
- Community 70
- Community 71
- Community 72
- Community 73
- Community 74
- Community 75
- Community 76
- Community 77
- Community 78
- Community 79
- Community 80
- Community 81
- Community 82
- Community 83
- Community 84
- Community 85
- Community 86
- Community 87
- Community 88
- Community 89
- Community 90
- Community 91
- Community 92
- Community 93
- Community 94
- Community 95
- Community 96
- Community 97
- Community 98
- Community 99
- Community 100
- Community 101
- Community 102
- Community 103
- Community 104
- Community 105
- Community 106
- Community 107
- Community 108
- Community 109
- Community 110
- Community 111
- Community 112
- Community 113
- Community 114
- Community 115
- Community 116
- Community 117
- Community 118
- Community 119
- Community 120
- Community 121
- Community 122
- Community 123
- Community 124
- Community 125
- Community 126
- Community 127
- Community 128
- Community 129
- Community 130
- Community 131
- Community 132
- Community 133
- Community 134
- Community 135
- Community 136
- Community 137
- Community 138
- Community 139
- Community 140
- Community 141
- Community 144
- Community 145
- Community 146
- Community 147
- Community 148
- Community 149
- Community 150
- Community 151
- Community 152
- Community 153
- Community 154
- Community 155
- Community 156
- Community 157
- Community 158
- Community 159
- Community 160
- Community 161
- Community 162

## God Nodes (most connected - your core abstractions)
1. `playInterfaceSound()` - 121 edges
2. `AppDataSnapshot` - 111 edges
3. `react` - 110 edges
4. `AIError` - 100 edges
5. `Button()` - 95 edges
6. `MeridianRepository` - 92 edges
7. `handlePremiumApiRoute()` - 83 edges
8. `useApp()` - 79 edges
9. `triggerMicroHaptic()` - 79 edges
10. `PremiumService` - 76 edges

## Surprising Connections (you probably didn't know these)
- `openLocalD1()` --calls--> `LocalSqliteD1Database`  [EXTRACTED]
  server.ts → src/server/localD1Adapter.ts
- `createAIApiRouter()` --calls--> `ServerCredentialVault`  [EXTRACTED]
  server.ts → src/server/ai/credentialVault.ts
- `IsolatedE2ERepository` --references--> `AppDataSnapshot`  [EXTRACTED]
  scripts/real-gemini-e2e.test.ts → src/application/ports.ts
- `IsolatedE2ERepository` --implements--> `MeridianRepository`  [EXTRACTED]
  scripts/real-gemini-e2e.test.ts → src/application/ports.ts
- `TestHarness` --references--> `AIGenerateDiagnosticEvent`  [EXTRACTED]
  src/server/ai/planGenerationFallback.test.ts → server.ts

## Import Cycles
- None detected.

## Communities (171 total, 43 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.05
Nodes (107): PROMPT_TEMPLATES, readBackupSafetyEnvironment(), addDays(), formatDisplayDate(), getMonthGrid(), parseDateKey(), toDateKey(), getUnlockedPalettes() (+99 more)

### Community 1 - "Community 1"
Cohesion: 0.04
Nodes (73): express, AIGenerateDiagnosticEvent, AIStreamDiagnosticEvent, AIStreamDiagnosticStage, createAIApiRouter(), createServer(), createStreamId(), __dirname (+65 more)

### Community 2 - "Community 2"
Cohesion: 0.04
Nodes (87): evaluateProviderGate(), ThirdPartyAIDisclosureGate, getState(), AIErrorUIContext, containsTechnicalErrorLeak(), ELIGIBILITY_USER_COPY, getDefaultContextMessage(), isEligibilityErrorCode() (+79 more)

### Community 3 - "Community 3"
Cohesion: 0.07
Nodes (8): AtomicXpTx, XPMutationOutcome, XPMutationResult, makeId(), withOptionalCrossTabLock(), XPService, getXpForAction(), applyReversibleXpReversal()

### Community 4 - "Community 4"
Cohesion: 0.04
Nodes (72): react-router-dom, services, WelcomeLaunchFlow(), AdBlockClassification, AdBlockProbeEvidence, AdFailureReason, AdPlacementId, AdPlacementMeta (+64 more)

### Community 6 - "Community 6"
Cohesion: 0.05
Nodes (59): AIError, AIRequest, AIResponse, AIStreamRequest, CoachComplexityLevel, CoachModelCapabilityTier, buildCoachDecisionRequest(), COACH_DECISION_QUESTIONS (+51 more)

### Community 7 - "Community 7"
Cohesion: 0.05
Nodes (30): createGeminiConfig(), MatrixMockProvider, createDefaultConfig(), MockAIProvider, ThirdPartyAIDisclosureGatePort, GEMINI_DECISION_MODEL_CONFIG, AICoachClassificationRequest, AICoachClassificationResult (+22 more)

### Community 8 - "Community 8"
Cohesion: 0.05
Nodes (71): lucide-react, motion, react, react-dom, LegalAcceptanceGate(), IosInstallVisual(), PwaInstallExperience(), PwaInstallGuideDialog() (+63 more)

### Community 9 - "Community 9"
Cohesion: 0.03
Nodes (21): seedSyncedDeviceForRecovery(), LocalSyncConflictEntry, SyncMutationOperation, ALLOWED_OUTBOX_TRANSITIONS, ClassifiedSyncError, computeRetryDelayMs(), DurableDeviceIdentityRecord, DurableRecoveryPhase (+13 more)

### Community 10 - "Community 10"
Cohesion: 0.04
Nodes (43): CoachTurnPhase, buildDeterministicIdempotencyKey(), CoachActionService, extractStreamingCoachReplyText(), formatConversationPrompt(), PRIMARY_OWNER_ID, ReferenceValidationOutcome, SupportedActionTypeList (+35 more)

### Community 11 - "Community 11"
Cohesion: 0.05
Nodes (52): PAGES_PROXY_TERMS_ACCEPTANCE, openLocalD1(), createTestServer(), MIGRATIONS_DIR, TEST_TERMS_ACCEPTANCE, getLegalPolicyById(), TermsAcceptanceProof, handleAuthSubmit() (+44 more)

### Community 12 - "Community 12"
Cohesion: 0.07
Nodes (55): buildCloudVaultKeyInfo(), buildDeviceWrapAad(), buildRecoveryVerifierInfo(), buildRecoveryWrapAad(), buildSyncDataKeyInfo(), DevicePublicKeyBundle, DeviceWrappedKeyEnvelope, E2EE_CRYPTO_CONSTANTS (+47 more)

### Community 13 - "Community 13"
Cohesion: 0.06
Nodes (68): formatShortDate(), emitMechaVfx(), commitIndex(), playInterfaceSound(), triggerMicroHaptic(), handleQuickCaptureTask(), launchTaskFocus(), FocusPage() (+60 more)

### Community 14 - "Community 14"
Cohesion: 0.06
Nodes (44): LegalConsentService, LegalConsentServiceOptions, AcceptanceType, createInitialLegalConsentState(), DEFAULT_OPTIONAL_ANALYTICS_NOTE, evaluateTermsAcceptance(), getLatestAcceptanceForPolicy(), isAcceptanceType() (+36 more)

### Community 15 - "Community 15"
Cohesion: 0.05
Nodes (61): useHoverIntent(), CommandPalette(), remember(), selectAction(), selectHabit(), selectRecent(), visit(), CommandPaletteProps (+53 more)

### Community 16 - "Community 16"
Cohesion: 0.04
Nodes (59): EmailDeliveryProviderPort, createStrictEnv(), limiter(), SECRET_KEY, parseBody(), PremiumRouteContext, NOW, SESSION_ID (+51 more)

### Community 17 - "Community 17"
Cohesion: 0.07
Nodes (60): GenerateCoachStructuredTurnParams, createInMemoryRoutingBackingData(), defaultAbortableSleep(), LocalAIRoutingServiceOptions, LocalDecisionAcquireResult, LocalDecisionRouteLease, LocalGeminiRouteLease, AI_GOVERNANCE_CONFIG (+52 more)

### Community 18 - "Community 18"
Cohesion: 0.07
Nodes (57): createXpReward(), AIExperienceContext, AIRecentlyUnlockedAchievement, AIRecentRewardActivityItem, AIUpcomingStreakMilestone, buildDeterministicAIXpContext(), formatAIXpContextLines(), sanitizeShortLabel() (+49 more)

### Community 19 - "Community 19"
Cohesion: 0.14
Nodes (54): DailyCoachingContextInput, DayCloseResult, PulledSyncBatchMutation, ReconcileSessionsResult, XPLedgerRepositoryPort, MERIDIAN_DB_BLOCKED_EVENT, MERIDIAN_DB_VERSIONCHANGE_EVENT, StoreState (+46 more)

### Community 21 - "Community 21"
Cohesion: 0.09
Nodes (66): getCommunitySegmentForAgeBand(), isMinorAgeBand(), AdminAuthResult, adminBanCommunityUser(), AdminCommunityAppealDbRow, AdminCommunityAppealRow, AdminCommunityReportDbRow, AdminCommunityReportRow (+58 more)

### Community 22 - "Community 22"
Cohesion: 0.06
Nodes (67): getEffectiveAgeBand(), resolveAgeBand(), canonicalizePublicKeyJwk(), E2eeDeviceEnrollmentStatus, DevicePlatform, ACCOUNT_LIFECYCLE_GC_BATCH_LIMIT, ACCOUNT_LIFECYCLE_GC_INTERVAL_MS, ACCOUNT_LIFECYCLE_RETENTION_MS (+59 more)

### Community 23 - "Community 23"
Cohesion: 0.05
Nodes (10): HttpPremiumBackendAdapter, parseRetryAfterHeaderMs(), PremiumApiError, clearCsrfToken(), CSRF_HEADER_NAME, getCsrfToken(), getCsrfTokenGeneration(), refreshCsrfToken() (+2 more)

### Community 24 - "Community 24"
Cohesion: 0.06
Nodes (53): recharts, computeAnalyticsRange(), getPresetRange(), getGreetingForHour(), DailyAffirmationCard(), handleRefresh(), DashboardRhythmChart(), HexReactorDial() (+45 more)

### Community 25 - "Community 25"
Cohesion: 0.08
Nodes (27): AIService, buildDecisionCacheKey(), CoachStreamResponse, CoachStructuredTurnResponse, createGenerationRequestId(), extractJsonBlock(), parseStructuredAIResponse(), sliceConversationPreservingLatest() (+19 more)

### Community 26 - "Community 26"
Cohesion: 0.07
Nodes (48): AIChatTurn, AIImageAttachment, CustomDiscoveredModel, CustomModelDiscoveryResult, validateGeminiApiKeyFormat(), PersistedLocalAIConfig, DurableQuotaState, QuotaReservationLease (+40 more)

### Community 27 - "Community 27"
Cohesion: 0.05
Nodes (51): ACHIEVEMENT_CATALOG, CalibrationWorkspaceAnimation(), CalibrationWorkspaceAnimationProps, MODULE_BAYS, ModuleBaySpec, CoachActionProposalsPanel(), DOMAIN_META, FIELD_LABELS (+43 more)

### Community 28 - "Community 28"
Cohesion: 0.05
Nodes (34): CloudflareRequestProperties, deriveEdgeCountry(), forwardApiRequest(), onRequest(), PagesApiProxyEnv, PagesFunctionContext, PagesRequest, ServiceBindingFetcher (+26 more)

### Community 29 - "Community 29"
Cohesion: 0.09
Nodes (10): SyncStoragePort, createDefaultCursor(), createUniqueOwnerId(), extractApiErrorFields(), MultiDeviceSyncEngine, outboxEntryToEnvelope(), SyncLockLostError, isPlaintextPayloadForbidden() (+2 more)

### Community 30 - "Community 30"
Cohesion: 0.05
Nodes (47): formatUserFacingAIError(), CALIBRATION_TOPICS, CalibrationConversationView(), handleConfirmRevision(), handleKeyDown(), handleSubmit(), CalibrationConversationViewProps, CalibrationRetryAction (+39 more)

### Community 31 - "Community 31"
Cohesion: 0.08
Nodes (16): createInitialStatus(), createRotationIdempotencyKey(), E2eeClientService, E2eeClientStatusSnapshot, E2eeCryptoPort, E2eeKeyRingHandle, E2eeKeyStoragePort, PersistedDeviceKeyPairRecord (+8 more)

### Community 32 - "Community 32"
Cohesion: 0.07
Nodes (52): AboutPage, AchievementsPage, AICoachPage, AISetupPage, AnalyticsPage, App(), AppErrorBoundary, AppRoutes() (+44 more)

### Community 33 - "Community 33"
Cohesion: 0.06
Nodes (33): computeSafePullHighWatermark(), WorkerAIGatewayOptions, GlobalQuotaCoordinatorDO, jsonResponse(), TrackedLease, DurableObjectIdLike, DurableObjectStateLike, MeridianWorkerEnv (+25 more)

### Community 34 - "Community 34"
Cohesion: 0.06
Nodes (50): isDaySessionSyncEntityId(), SyncPushAcceptedItem, validateXpLedgerSyncPayload(), AccountDeletionReceipt, AccountLifecycleStatus, AccountSyncState, CloudVaultKeyEnvelope, CoreSyncEntityType (+42 more)

### Community 35 - "Community 35"
Cohesion: 0.08
Nodes (37): buildDailyCoachingContext(), buildGoalPlanningContext(), buildProgressReviewContext(), buildTargetedCoachingContext(), clampContext(), TargetedCoachingContextPlan, AnalyticsOverview, DailyAnalyticsPoint (+29 more)

### Community 36 - "Community 36"
Cohesion: 0.06
Nodes (45): getEligibleGuideProviders(), getProviderPricingBadgeLabel(), getVerifiedGuideBaseUrl(), PROVIDER_GUIDE_DISCLAIMER, PROVIDER_GUIDE_LAST_VERIFIED, PROVIDER_GUIDE_NOT_AI_BANNER, PROVIDER_GUIDE_PROVIDERS, PROVIDER_GUIDE_SEEN_STORAGE_KEY (+37 more)

### Community 37 - "Community 37"
Cohesion: 0.05
Nodes (10): backspaceIn(), MiniDocument, MiniElement, visit(), MiniEvent, MiniNode, MiniText, pasteInto() (+2 more)

### Community 39 - "Community 39"
Cohesion: 0.06
Nodes (37): mapCalibrationResultToWorkspaceBundle(), pickLocalGroundedAffirmation(), buildDailyAffirmationPrompt(), CalibrationResultSchema, PriorityActionItem, AchievementCategory, CalibrationInitStatus, CalibrationMessage (+29 more)

### Community 41 - "Community 41"
Cohesion: 0.08
Nodes (46): BINARY_UNITS, classifyHabitTrackingType(), ComputedHabitProgress, computeHabitProgressUpdate(), DECIMAL_UNITS, DURATION_HOUR_UNITS, DURATION_MINUTE_UNITS, DURATION_SECOND_UNITS (+38 more)

### Community 42 - "Community 42"
Cohesion: 0.05
Nodes (5): DexieMeridianRepository, createDefaultChallenges(), createDefaultFocusSettings(), createDefaultPreferences(), createDefaultProfile()

### Community 44 - "Community 44"
Cohesion: 0.05
Nodes (40): checkCommunityContentModeration(), checkNicknameSafety(), checkNormalizedContentSafety(), CloudAccountExportE2eeMetadata, CloudAccountExportManifest, CommunityAppeal, CommunityModerationConsent, CommunityStrikeType (+32 more)

### Community 45 - "Community 45"
Cohesion: 0.07
Nodes (20): deepClone(), InMemoryLocalRoutingStore, InMemoryRoutingBackingData, AICapabilityDefinition, AICoachClassificationCompactTurn, AICoachClassificationContextOverview, AIErrorDetails, AIModelInfo (+12 more)

### Community 47 - "Community 47"
Cohesion: 0.07
Nodes (18): XPServiceOptions, FakeBroadcastChannel, FakeBroadcastHub, isValidXPSyncMessage(), VALID_EVENT_TYPE_SET, XP_SYNC_CHANNEL_NAME, XP_SYNC_EVENT_TYPES, XPSyncEventMessage (+10 more)

### Community 48 - "Community 48"
Cohesion: 0.07
Nodes (25): createMutationNonce(), makeEntityKey(), stageEntityUpsert(), stableHash(), stableJsonStringify(), createInMemoryRepo(), createMemoryStorage(), createMockBackend() (+17 more)

### Community 49 - "Community 49"
Cohesion: 0.08
Nodes (40): ContextualUtilityContextValue, useContextualUtility(), ContextualLeftUtility(), renderExpandedCard(), renderSlimRail(), ContextualLeftUtilityProps, ContextualUtilityHeaderTrigger(), ContextualUtilityHeaderTriggerProps (+32 more)

### Community 51 - "Community 51"
Cohesion: 0.06
Nodes (7): setupTestDom(), TestDocument, TestElement, walk(), TestEvent, TestNode, TestText

### Community 52 - "Community 52"
Cohesion: 0.10
Nodes (20): createFixtureSnapshot(), CandidateSection, CATEGORY_SIGNAL_RULES, CategoryPatterns, estimateTextTokens(), parseCalibrationDraft(), PersonalContextEngine, PRIORITY_RANK (+12 more)

### Community 55 - "Community 55"
Cohesion: 0.11
Nodes (36): api(), auth(), browserRequestHandler(), clickVisibleLink(), computeSignature(), createGoalViaUi(), __dirname, DIST (+28 more)

### Community 56 - "Community 56"
Cohesion: 0.11
Nodes (11): PremiumLocalState, enablePremiumSync(), SyncMutationEnvelope, base64ToBytes(), bytesToBase64(), createDefaultState(), detectDeviceLabel(), detectDevicePlatform() (+3 more)

### Community 57 - "Community 57"
Cohesion: 0.10
Nodes (29): HudChip(), EXTRA_SYSTEMS, FeatureIconKey, FeatureModule, getFeatureBySlug(), HERO_EASE, LaunchCta(), LEFT_TELEMETRY_LINES (+21 more)

### Community 58 - "Community 58"
Cohesion: 0.08
Nodes (34): description, devDependencies, autoprefixer@^10.4.21, dependency-cruiser@^18.9.0, esbuild@^0.28.2, tailwindcss@^4.3.3, @tailwindcss/vite@^4.3.3, tsx@^4.21.0 (+26 more)

### Community 59 - "Community 59"
Cohesion: 0.11
Nodes (28): createPointerClickDeduper(), HoverIntentOptions, isPointInHoverTriangle(), isPointInTriangle(), MECHA_SPRING_DETENT, MECHA_SPRING_DRAWER, Point2D, PointerScrubOptions (+20 more)

### Community 60 - "Community 60"
Cohesion: 0.10
Nodes (30): subscribeUpdateState(), getBackupSafetyWarning(), DEFAULT_INSTALL_DISMISS_COOLDOWN_MS, describeStoragePersistenceGuidance(), detectPwaBrowser(), detectPwaPlatform(), InstallEnvironmentState, InstallOffer (+22 more)

### Community 61 - "Community 61"
Cohesion: 0.09
Nodes (26): DEMO_COACH_EXCHANGE, DEMO_COACH_PROMPTS, DEMO_DASHBOARD, DEMO_FOCUS, DEMO_HABITS, DEMO_HEATMAP, DEMO_TABS, DemoCoachPrompt (+18 more)

### Community 62 - "Community 62"
Cohesion: 0.08
Nodes (13): createInitialCalibrationSession(), createUniqueInitId(), createActiveConversationSession(), createMemoryStorage(), createSynthesisSession(), generate(), streamChat(), SYNTHETIC_BYOK_KEY (+5 more)

### Community 63 - "Community 63"
Cohesion: 0.08
Nodes (29): buildCalibrationCorrectionPrompt(), buildCalibrationSynthesisPrompt(), CALIBRATION_META_PREFIX, CALIBRATION_META_SUFFIX, CALIBRATION_READY_FOR_REVIEW_MARKER, CalibrationConversationPromptParams, CalibrationEssentialContextReport, CalibrationSufficiencyReport (+21 more)

### Community 64 - "Community 64"
Cohesion: 0.12
Nodes (27): ASCENSION_BURST_DURATION_MS, buildCrestInnerPolygon(), buildCrestOuterPolygon(), buildTotemPolygonPoints(), cross2D(), describeSvgArc(), getSigilStrokeScale(), Point2D (+19 more)

### Community 65 - "Community 65"
Cohesion: 0.12
Nodes (27): SOUND_CUE_LIMITS, SOUND_CUES, DataTicks(), formatDataTicks(), getDataTicksSubscriberCount(), handleVisibility(), startInterval(), stopInterval() (+19 more)

### Community 66 - "Community 66"
Cohesion: 0.14
Nodes (18): SYNTHETIC_AQ_KEY, SYNTHETIC_GEMINI_KEY, AITransportMode, assertCloudCapabilityAllowed(), CapabilityDeniedError, CloudCapabilityId, CloudInfrastructureAvailability, CURRENT_RELEASE_CLOUD_AVAILABILITY (+10 more)

### Community 68 - "Community 68"
Cohesion: 0.19
Nodes (27): blockRealAdRequests(), buildMockAccount(), buildPremiumState(), installAdSenseMock(), mockPremiumApi(), PREMIUM_STATE_KEY, readAdStateFromPage(), seedAdState() (+19 more)

### Community 69 - "Community 69"
Cohesion: 0.12
Nodes (24): attachDistServer(), contentTypeFor(), isServiceWorkerAsset(), MIME, recordIntercept(), AD_HOST_HINTS, buildEvidence(), buildPersistenceEvidence() (+16 more)

### Community 70 - "Community 70"
Cohesion: 0.11
Nodes (18): vite@^8.3.0, vite-plugin-pwa@^2.0.0, vite, vite-plugin-pwa, ADS_ENV_KEYS, AdsConfigMode, AdsConfigValidationResult, ADSENSE_VERIFICATION_META_NAME (+10 more)

### Community 71 - "Community 71"
Cohesion: 0.07
Nodes (28): dependencies, cmdk@^1.1.1, dexie@^4.4.7, @dnd-kit/core@^6.3.1, @dnd-kit/sortable@^10.0.0, @dnd-kit/utilities@^3.2.2, dotenv@^17.2.3, express@^4.21.2 (+20 more)

### Community 72 - "Community 72"
Cohesion: 0.13
Nodes (21): AboutPage, App(), appRoutePatterns, AppRuntime, ContactPage, FeaturePage, isPublicMarketingPath(), LegalPolicyDetailPage (+13 more)

### Community 74 - "Community 74"
Cohesion: 0.16
Nodes (10): buildTranscriptForSynthesis(), CalibrationService, createMessageId(), extractConfirmedFact(), getNextTopicId(), buildCalibrationConversationPrompt(), evaluateCalibrationEssentialContext(), evaluateCalibrationSufficiency() (+2 more)

### Community 75 - "Community 75"
Cohesion: 0.14
Nodes (17): resolveEncryptionMasterSecret(), SessionCoordinatorDO, createInitialAbuseState(), decayAbuseScore(), deriveSessionTrustTier(), evaluateAbuseDefenseAction(), recordAbuseSignal(), recordTurnstileRecovery() (+9 more)

### Community 76 - "Community 76"
Cohesion: 0.10
Nodes (21): AgeBand, AgeBandResolutionResult, CommunitySegment, EffectiveAgeBandResult, ResolvedAgeBand, SIGNUP_AGE_BLOCKED_STORAGE_KEY, SubscriptionStatus, AI_SETUP_SIDEBAR_CONTENT (+13 more)

### Community 77 - "Community 77"
Cohesion: 0.14
Nodes (7): getAppContainer(), normalizeInstallOutcome(), PwaInstallOutcome, PwaInstallState, resolveInstallEnvironment(), PwaInstallController, PwaInstallStorageLike

### Community 78 - "Community 78"
Cohesion: 0.07
Nodes (25): ActionMetaFields, ArchiveHabitPayloadSchema, CoachActionDomain, CoachActionEnvelopeSchema, CoachActionItemSchema, CoachActionRegistryEntry, CoachActionRiskLevel, CoachActionType (+17 more)

### Community 79 - "Community 79"
Cohesion: 0.09
Nodes (23): entry, files, manifest, manifestPath, root, visit(), visited, welcome (+15 more)

### Community 80 - "Community 80"
Cohesion: 0.10
Nodes (20): DEFAULT_TELEMETRY_LINES, NeuralThinkingCard(), NeuralThinkingCardProps, AICoachPage(), executeCoachTurn(), handleAddActionAsTask(), handleConfirmAllSafe(), handleConfirmDisclosure() (+12 more)

### Community 81 - "Community 81"
Cohesion: 0.19
Nodes (22): api(), __dirname, DIST, EVIDENCE, getCsrfToken(), main(), record(), REPO (+14 more)

### Community 82 - "Community 82"
Cohesion: 0.15
Nodes (22): Reveal(), RevealItem(), SectionTitle(), useRevealVariants(), BOOT_SEQUENCE_STORAGE_KEY, BOOT_LINES, Counter(), hasSeenBoot() (+14 more)

### Community 83 - "Community 83"
Cohesion: 0.14
Nodes (17): CHUNK_LOAD_ERROR_PATTERNS, ChunkRecoveryRuntime, clearChunkReloadGuard(), getDefaultStorage(), installVitePreloadErrorRecovery(), handler(), isChunkLoadError(), lazyWithRecovery() (+9 more)

### Community 84 - "Community 84"
Cohesion: 0.15
Nodes (23): account_lifecycle_events, community_reports, day_session_records, devices, idx_account_lifecycle_user, idx_community_reports_target, idx_devices_user_revoked, idx_sync_records_pull (+15 more)

### Community 85 - "Community 85"
Cohesion: 0.09
Nodes (22): AIDailyAffirmationPayload, AIDailyAffirmationSchema, CalibrationFocusSettingsPayload, CalibrationFocusSettingsSchema, CalibrationGoalPayload, CalibrationGoalSchema, CalibrationHabitPayload, CalibrationHabitSchema (+14 more)

### Community 86 - "Community 86"
Cohesion: 0.14
Nodes (21): evaluateGeminiAvailability(), GEMINI_REJECTION_MESSAGES, GeminiAgeBand, GeminiAvailabilityDecision, GeminiAvailabilityInput, GeminiRegionCheckState, GeminiRejectionAction, GeminiRejectionCode (+13 more)

### Community 87 - "Community 87"
Cohesion: 0.09
Nodes (22): concurrency, cancel-in-progress, group, jobs, verify, name, on, pull_request (+14 more)

### Community 88 - "Community 88"
Cohesion: 0.12
Nodes (15): acceptLegalGateIfVisible(), alertTextFor(), assertError(), check(), counters, openCoachSession(), providerEvents, resetCounters() (+7 more)

### Community 89 - "Community 89"
Cohesion: 0.17
Nodes (17): assertReplacementSnapshotSafe(), buildExportPayload(), collectIntegrityWarnings(), countDuplicateIdsWithinPayload(), ImportPreviewSummary, isPrivateKeyJwk(), mergeByDayId(), mergeById() (+9 more)

### Community 90 - "Community 90"
Cohesion: 0.11
Nodes (17): root, urls, assetNames, baseHtml, { body: notFoundBody, head: notFoundHead }, dist, fontNames, fontPreloads (+9 more)

### Community 91 - "Community 91"
Cohesion: 0.18
Nodes (20): getServerEntitlementSnapshot(), bytesToHex(), computeStripeWebhookSignatureHeader(), createStripeBillingPortalSession(), createStripeCheckoutSession(), getBillingPublicConfig(), hmacSha256Hex(), processStripeWebhook() (+12 more)

### Community 92 - "Community 92"
Cohesion: 0.10
Nodes (3): DurableObjectStorageLike, InstrumentedDOStorage, MockDurableObjectStorage

### Community 93 - "Community 93"
Cohesion: 0.18
Nodes (19): inspectIndexedDB(), readStoreRecords(), snapshotIndexedDB(), check(), closeDialogOrExplain(), ctx, details, expectFields() (+11 more)

### Community 94 - "Community 94"
Cohesion: 0.12
Nodes (19): zod@^4.6.7, zod, AIFoodRecognitionSchema, AIGoalBreakdownSchema, AIOutfitFeedbackSchema, AISocialFeedbackSchema, boundedRecords, ChallengeCreateSchema (+11 more)

### Community 95 - "Community 95"
Cohesion: 0.15
Nodes (16): BACKUP_REMINDER_INTERVAL_DAYS, BACKUP_REMINDER_INTERVAL_MS, BackupReminderState, BackupSafetyEnvironmentInput, BackupTimestampStorage, evaluateBackupReminderState(), formatLastBackupLabel(), getBackupReminderState() (+8 more)

### Community 96 - "Community 96"
Cohesion: 0.19
Nodes (17): CanonicalCalibrationTopicId, CalibrationProcessingCore(), CalibrationProcessingCoreProps, CONSTELLATION_NODES, DEGREE_TICKS, SYNTHESIS_PILLS, CalibrationProcessingStage, CalibrationProcessingVisibilityInput (+9 more)

### Community 97 - "Community 97"
Cohesion: 0.11
Nodes (19): scripts, ads:config:check, build, clean, deploy:production, dev, lint, pages:config:check (+11 more)

### Community 98 - "Community 98"
Cohesion: 0.13
Nodes (7): getWaitlistTurnstileToken(), createTurnstileTokenProvider(), readConfiguredTurnstileSiteKey(), TURNSTILE_SCRIPT_URL, TurnstileClientOptions, TurnstileGlobalApi, TurnstileRenderOptions

### Community 100 - "Community 100"
Cohesion: 0.13
Nodes (8): ANDROID_CHROME, createController(), createFakeWindow(), createMatchMedia(), createMediaQuery(), createMemoryStorage(), IOS_CHROME, IOS_SAFARI

### Community 101 - "Community 101"
Cohesion: 0.19
Nodes (14): FAQ_ITEMS, FaqItem, GITHUB_URL, LEGAL_DISCLAIMERS, LICENSE_NAME, MARKETING_FLAGS, POSITIONING, SITE_NAME (+6 more)

### Community 102 - "Community 102"
Cohesion: 0.16
Nodes (17): community_comments, community_posts, idx_community_comments_post, idx_community_comments_user, idx_community_posts_feed, idx_community_posts_user, idx_community_posts_segment, community_comments_new (+9 more)

### Community 103 - "Community 103"
Cohesion: 0.24
Nodes (3): PwaUpdateState, WebPwaLifecycleManager, bindRegistration()

### Community 104 - "Community 104"
Cohesion: 0.17
Nodes (17): EXPECTED_ACCOUNT_ID, EXPECTED_COMMIT_ANCESTOR, EXPECTED_D1_NAME, EXPECTED_D1_UUID, EXPECTED_PAGES_PROJECT, EXPECTED_PAGES_URL, EXPECTED_WORKER_NAME, fail() (+9 more)

### Community 105 - "Community 105"
Cohesion: 0.22
Nodes (12): AdAvailabilityPort, AdSenseSlotConfig, AdSenseEnv, canLoadAdSense(), ensureAdSenseScriptLoaded(), getImportMetaEnv(), isValidPublisherId(), isValidSlotId() (+4 more)

### Community 106 - "Community 106"
Cohesion: 0.12
Nodes (7): validateSwMessage(), ALLOWED_STATIC_CACHE_PREFIXES, BroadcastChannelLike, RegisterSwCallbacks, RegisterSwFn, createMemoryStorage(), WebPwaLifecycleOptions

### Community 107 - "Community 107"
Cohesion: 0.18
Nodes (10): APP_CONFIG, SupportedModelId, TEEN_AD_SUPPRESSED_PLACEMENTS, TEEN_AD_SUPPRESSED_ROUTE_PREFIXES, AD_PLACEMENTS, ADS_ENABLED, AdSenseProvider, fakeDocument() (+2 more)

### Community 108 - "Community 108"
Cohesion: 0.13
Nodes (8): ConflictResolver, FriendSummary, PublicProfileCard, RemoteDataSource, SharedChallengePreview, SocialService, SyncState, LocalSocialAdapter

### Community 109 - "Community 109"
Cohesion: 0.20
Nodes (14): DashboardWidgetId, DashboardEditGrid(), DashboardEditGridProps, SORT_ANNOUNCEMENTS, SortableWidget(), DASHBOARD_SIZE_SPANS, DashboardWidgetSize, DEFAULT_DASHBOARD_LAYOUT (+6 more)

### Community 110 - "Community 110"
Cohesion: 0.18
Nodes (13): AI_SCREENING_TIMEOUT_MS, AiScreeningOutcome, CLOUDFLARE_LLAMA_GUARD_MODEL_ID, extractLlamaGuardText(), FALLBACK_MAPPING, LLAMA_GUARD_CATEGORY_MAP, LlamaGuardCategoryMapping, LlamaGuardCode (+5 more)

### Community 111 - "Community 111"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+9 more)

### Community 112 - "Community 112"
Cohesion: 0.12
Nodes (15): args, { chromium }, csp, DIST, headersRaw, loadPlaywright(), MIME, outArg (+7 more)

### Community 113 - "Community 113"
Cohesion: 0.13
Nodes (10): INSTALL_DISMISS_STORAGE_KEY, PwaInstallControllerOptions, PwaInstallMediaQueryLike, PwaInstallNavigatorLike, PwaInstallPromptEventLike, PwaInstallUserAgentDataLike, PwaInstallWindowLike, resolveDefaultNavigator() (+2 more)

### Community 114 - "Community 114"
Cohesion: 0.20
Nodes (17): LaunchFlowContent(), handleSkipToDashboard(), handleStartCalibration(), recordFirstUseLegalAcceptance(), trackMarketingEvent(), createInitialSandbox(), LiveDemoSection(), cycleNextExample() (+9 more)

### Community 115 - "Community 115"
Cohesion: 0.18
Nodes (14): getLegalPolicyBySlug(), CURRENT_POLICY_VERSION, LEGAL_POLICY_NAV_ITEMS, LegalPolicyId, LegalPolicyNavItem, OFFICIAL_CONTACT_EMAIL, LegalFooter(), LegalFooterProps (+6 more)

### Community 116 - "Community 116"
Cohesion: 0.21
Nodes (15): findClosingDelimiter(), getIndentWidth(), isBlockStarter(), isExternalUrl(), isWordChar(), ListBlockNode, ListItemNode, MarkdownViewProps (+7 more)

### Community 117 - "Community 117"
Cohesion: 0.15
Nodes (5): seedCommittedXp(), D1PreparedStatementLike, D1ResultLike, batch(), SqlitePreparedStatement

### Community 118 - "Community 118"
Cohesion: 0.13
Nodes (11): collectFiles(), dfs(), files, Layer, layerMatrix, localGraph, SRC_ROOT, Violation (+3 more)

### Community 119 - "Community 119"
Cohesion: 0.20
Nodes (5): FocusBlockerAdapter, PlatformCapabilities, PlatformCapabilityService, WebFocusBlockerAdapter, WebPlatformCapabilityService

### Community 120 - "Community 120"
Cohesion: 0.18
Nodes (7): CommunityPage(), handleCreateComment(), handleCreatePost(), handleUpdateComment(), handleUpdatePost(), recordScreeningNoticeLocal(), extractScreeningRejection()

### Community 122 - "Community 122"
Cohesion: 0.18
Nodes (7): E2eeSyncPanel(), handleCloseEnrollment(), handleCloseRecovery(), handleCloseRotate(), handleCompleteEnrollment(), handleConfirmRotate(), handleSubmitRecovery()

### Community 123 - "Community 123"
Cohesion: 0.20
Nodes (13): buildAuthSessionCookieHeader(), authSessionHeaders(), createRequest(), maybeIssueCsrfHeader(), base64ToBytes(), bytesToBase64(), createCsrfToken(), decryptSecretValue() (+5 more)

### Community 124 - "Community 124"
Cohesion: 0.31
Nodes (13): assertSafeCustomProviderUrl(), BLOCKED_HOSTNAMES, BLOCKED_SUFFIXES, isIPv4Literal(), isIPv6Literal(), isPrivateOrReservedIP(), isPrivateOrReservedIPv4(), isPrivateOrReservedIPv6() (+5 more)

### Community 128 - "Community 128"
Cohesion: 0.23
Nodes (9): require, resolveChromiumExecutable(), __dirname, DIST, main(), MIME, REPO, seedEligibleWorkspace() (+1 more)

### Community 129 - "Community 129"
Cohesion: 0.26
Nodes (11): community_content_edits, community_reports_new, community_strikes, community_user_blocks, idx_community_content_edits_content, idx_community_strikes_user, idx_community_user_blocks_blocked, idx_community_user_blocks_blocker (+3 more)

### Community 130 - "Community 130"
Cohesion: 0.27
Nodes (4): createEmptySession(), getServerDefaultGeminiKey(), parseCookies(), ServerCredentialVault

### Community 131 - "Community 131"
Cohesion: 0.29
Nodes (10): billing_customers, cloud_backups, idx_billing_customers_external, idx_cloud_backups_user_created, idx_cloud_backups_user_version, idx_payment_webhook_events_user, idx_subscriptions_status, idx_subscriptions_user_updated (+2 more)

### Community 132 - "Community 132"
Cohesion: 0.33
Nodes (8): classifyStorageFailure(), describeStorageFailure(), errorCode(), errorMessage(), errorName(), isIndexedDbAvailable(), StorageFailureInfo, StorageFailureKind

### Community 133 - "Community 133"
Cohesion: 0.24
Nodes (10): MAX_CLOUD_BACKUP_BYTES, MAX_SUPPORTED_BACKUP_SCHEMA_VERSION, CloudBackupRow, createCloudBackup(), deleteCloudBackup(), getCloudBackupForRestore(), listCloudBackups(), MAX_BACKUPS_LIST_LIMIT (+2 more)

### Community 134 - "Community 134"
Cohesion: 0.25
Nodes (8): AZIMUTH_TICKS, CommandCore(), CoreSatellite, IdleParticles(), ParticleField, SATELLITES, useMediaQuery(), DataNode

### Community 135 - "Community 135"
Cohesion: 0.20
Nodes (8): pruneDeletedAccountTombstones(), pruneExpiredAccountLifecycleEvents(), MockSessionRow, MockUserRow, RecordedLifecycleEvent, D1DatabaseLike, runCleanup(), generateCorrelationId()

### Community 136 - "Community 136"
Cohesion: 0.20
Nodes (4): geminiCalls, results, streamPayloads, SYNTHETIC_AIZA_KEY

### Community 137 - "Community 137"
Cohesion: 0.27
Nodes (9): applied_mutations, idx_applied_mutations_seq, entitlement_events, idx_applied_mutations_expires, idx_applied_mutations_unique_seq, idx_entitlement_events_user, idx_premium_entitlements_status, premium_entitlements (+1 more)

### Community 138 - "Community 138"
Cohesion: 0.27
Nodes (9): account_deletion_receipts, auth_rate_limits, e2ee_device_keys, e2ee_key_metadata, e2ee_recovery_blobs, e2ee_wrapped_keys, idx_auth_rate_limits_updated, idx_e2ee_device_keys_status (+1 more)

### Community 139 - "Community 139"
Cohesion: 0.38
Nodes (3): SyncRunOutcome, AuthenticatedAccount, ValidatedAuthContext

### Community 145 - "Community 145"
Cohesion: 0.36
Nodes (6): DEFAULT_QUIET_HOURS_END, DEFAULT_QUIET_HOURS_START, isMinorAgeBand(), isWithinQuietHours(), parseHHMM(), shouldSuppressLocalNotification()

### Community 146 - "Community 146"
Cohesion: 0.33
Nodes (7): EnvVisualResponse, EnvZoneId, resolveEnvVisualResponse(), resolveEnvZoneFromRoute(), ROUTE_TO_ZONE_PREFIXES, shouldPauseEnvironmentAnimations(), ZONE_RESPONSES

### Community 147 - "Community 147"
Cohesion: 0.28
Nodes (4): createLightweightMockD1(), executeFirst(), executeRun(), makePrepared()

### Community 148 - "Community 148"
Cohesion: 0.38
Nodes (3): SyncEngine, SyncStatus, LocalOnlySyncEngine

## Knowledge Gaps
- **11 isolated node(s):** `RFC-1918`, `EXPECTED_ACCOUNT_ID`, `EXPECTED_COMMIT_ANCESTOR`, `EXPECTED_D1_NAME`, `EXPECTED_D1_UUID` (+6 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 1764 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **43 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Community 8` to `Community 0`, `Community 2`, `Community 4`, `Community 14`, `Community 15`, `Community 19`, `Community 24`, `Community 27`, `Community 28`, `Community 30`, `Community 32`, `Community 36`, `Community 41`, `Community 49`, `Community 57`, `Community 58`, `Community 59`, `Community 61`, `Community 64`, `Community 65`, `Community 71`, `Community 72`, `Community 76`, `Community 80`, `Community 82`, `Community 83`, `Community 90`, `Community 96`, `Community 101`, `Community 107`, `Community 109`, `Community 115`, `Community 116`, `Community 122`, `Community 134`?**
  _High betweenness centrality (0.078) - this node is a cross-community bridge._
- **What connects `RFC-1918`, `EXPECTED_ACCOUNT_ID`, `EXPECTED_COMMIT_ANCESTOR` to the rest of the system?**
  _11 weakly-connected nodes found - possible missing edges._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.05052693785088151 - nodes in this community are weakly interconnected._
- **Why does `MeridianRepository` connect `Community 20` to `Community 1`, `Community 4`, `Community 7`, `Community 10`, `Community 11`, `Community 14`, `Community 18`, `Community 19`, `Community 29`, `Community 38`, `Community 39`, `Community 40`, `Community 42`, `Community 43`, `Community 46`, `Community 48`, `Community 50`, `Community 52`, `Community 53`, `Community 54`, `Community 62`, `Community 74`, `Community 99`, `Community 140`, `Community 142`, `Community 143`?**
  _High betweenness centrality (0.053) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.03510090167453843 - nodes in this community are weakly interconnected._
- **Why does `IsolatedE2ERepository` connect `Community 43` to `Community 7`, `Community 10`, `Community 20`, `Community 52`, `Community 73`, `Community 162`, `Community 163`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.03945088631214181 - nodes in this community are weakly interconnected._
