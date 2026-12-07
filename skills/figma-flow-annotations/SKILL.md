---
name: figma-flow-annotations
description: Add editable, labeled transition arrows when creating or updating a Figma prototype or user flow diagram. Use when a control or decision leads to a screen, overlay, return path, or state change. For mapping the logical paths first, use `user-flow-diagram`.
---
# Figma Flow Annotations

## What You Do

While drawing a prototype or flow diagram in the requested Figma file, annotate its transitions as part of the same deliverable. For an existing design, inspect the target frames, controls, overlays and reactions before adding marks. For a planning-only request, describe the transitions in the plan.

## Start each arrow at the action

Map each specified transition to a source control (or decision node), trigger, condition if relevant, action and destination. Trace overlay dismissals back to the invoking screen and state. Use requirements, existing labels and reactions to resolve the target. Flag a missing destination or conflicting behavior for review instead of inventing a branch.

Draw an editable arrow with a clear head at its destination. Use a short label in the design's language naming the trigger and outcome. Put branch conditions beside the corresponding arrows and route lines through the space between screens. For a flowchart, use its existing nodes as endpoints. For a screen, identify the control even when the line starts at the frame edge. Preserve existing prototype reactions. Treat requests for interactions or flow directions as requests for static canvas arrows and labels by default. Add native reactions and a playback start only when the user explicitly asks for a clickable prototype.

## Keep editing and movement predictable

Scope marks to the smallest suitable shared parent on the canvas. Keep screen-local labels with the screen they describe. Place cross-screen arrows beside the participating frames inside their common section or group. Use attached endpoints where supported. For loose lines, recompute their endpoints when updating the flow after a frame moves. Keep labels and arrowheads editable. Avoid clipping, auto-layout shifts and transparent hit areas over controls. Preserve instance structure and existing screen coordinates.

If the marks must live in a separate layer, group just the arrows and labels by flow, name the group, lock it and read back its lock state. Keep the prototype and its parent unlocked. If locking is unsupported, put marks in a clear gutter outside selectable content and report the remaining lock check. Use the available Figma editing connection for canvas writes. With read-only access, return the transition list and identify the pending canvas work.

## Best Practices

- Match existing generated annotations by source, trigger, condition and action on each update. Change their destination and wording in place. Preserve unrelated user-authored notes.
- Read back arrow targets, label text and parentage. Check a representative button can still be selected in the editor and that moving the owning container carries its marks. Restore its position after a move check.
- Distinguish verified editor selection, verified preview behavior and any checks the available tool could not perform.
