# Data report

Event-level split written by `ml/split.py`.

- Events discovered: 3
- Train events: northal (13893 chips across 1 events)
- Validation events: nebraska (7180 chips across 1 events)
- Test events: nebraska (7180 chips across 1 events)
- DEMO_HOLDOUT: `bangladesh` (4136 chips across 1 events)
- DEMO_HOLDOUT excluded from training and validation: **true**

Class balance is computed in the audit (`docs/data-contract.md`) per event.
Because the split is by event, each split inherits that event's balance and does not mix geographies.

validation and test list the same region only when fewer than three regions remain after the holdout. That overlap is recorded here so it is not silent.

The holdout preference is the Bangladesh event when the audit found one, so later rainfall lookups use a real footprint from the dataset.
