import * as assert from "assert";
import { normalizeGuideFlowConfig } from "../../core/guide-next/guide-flow-utils";

const flow = normalizeGuideFlowConfig({
    guideId: "test.flow-defaults",
    version: 1,
    stepDefaults: {
        targetMissPolicy: "wait",
        waitTargetTimeout: 4,
        passThrough: true,
        maskPadding: { left: 8, right: 8, top: 8, bottom: 8 },
        showFinger: true,
    },
    steps: [
        {
            id: "tap-default-target",
            kind: "tap",
            target: "target.default",
        },
        {
            id: "tap-override-target",
            kind: "tap",
            target: "target.override",
            passThrough: false,
            waitTargetTimeout: 9,
        },
    ],
});

const defaultStep = flow.steps[0] as any;
assert.strictEqual(defaultStep.targetMissPolicy, "wait", "step should inherit target miss policy");
assert.strictEqual(defaultStep.waitTargetTimeout, 4, "step should inherit wait target timeout");
assert.strictEqual(defaultStep.passThrough, true, "step should inherit pass-through");
assert.deepStrictEqual(defaultStep.maskPadding, { left: 8, right: 8, top: 8, bottom: 8 }, "step should inherit mask padding");
assert.strictEqual(defaultStep.showFinger, true, "step should inherit finger visibility");

const overrideStep = flow.steps[1] as any;
assert.strictEqual(overrideStep.passThrough, false, "step should override pass-through default");
assert.strictEqual(overrideStep.waitTargetTimeout, 9, "step should override wait target timeout default");
assert.strictEqual(overrideStep.targetMissPolicy, "wait", "step should still inherit unspecified defaults");

console.log("guide-flow-defaults.test passed");
