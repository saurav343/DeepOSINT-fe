# Service integration guide

Publish the implemented contract and capability before wiring transport. Refresh the generated client, implement a feature adapter that maps validated responses into the relevant view model, and replace gated operation controls only after permission-aware live tests pass. See the feature matrix for UI targets and proposed API requirements for operation semantics.

The PlanDraft browser workflow and recursive extraction schema editors produce local review drafts aligned to the engine domain shapes. Do not attach those drafts to current v1 job requests. A future planning or workflow API must define its accepted schema version, selector and action limits, authorization rules, execution capability, validation errors and safe non-destructive action policy before an adapter serializes and submits them.

For streaming, provide StreamSource and snapshot functions to followEvents. Keep the current TanStack polling path as the fallback. Verify reconnect, cancellation, stale sessions and bounded replay in the released adapter.
