import * as assert from "assert";
import { ECS } from "../../runtime";

class TestComponentA extends ECS.Component {
    value = 0;
    initCount = 0;

    init(): void {
        this.value = 0;
        this.initCount++;
    }
}

class TestComponentB extends ECS.Component {
    init(): void {
    }
}

class TestComponentC extends ECS.Component {
    init(): void {
    }
}

class TestComponentD extends ECS.Component {
    init(): void {
    }
}

class TestComponentE extends ECS.Component {
    init(): void {
    }
}

ECS.register("EcsCoreTestA")(TestComponentA);
ECS.register("EcsCoreTestB")(TestComponentB);
ECS.register("EcsCoreTestC")(TestComponentC);
ECS.register("EcsCoreTestE")(TestComponentE);

class EnterCountingSystem extends ECS.ComblockSystem {
    public enterCount = 0;
    public updateCount = 0;

    filter(): any {
        return ECS.anyOf(TestComponentA, TestComponentB);
    }

    entityEnter(entities: any[]): void {
        this.enterCount += entities.length;
    }

    update(_entities: any[]): void {
        this.updateCount++;
    }
}

class FirstUpdateOnlySystem extends ECS.ComblockSystem {
    public firstUpdateCount = 0;
    public updateCount = 0;

    filter(): any {
        return ECS.allOf(TestComponentA);
    }

    firstUpdate(entities: any[]): void {
        this.firstUpdateCount++;
        assert.strictEqual(entities.length, 1, "firstUpdate should receive the matching entities");
    }

    update(_entities: any[]): void {
        this.updateCount++;
    }
}

class AddedReactiveSystem extends ECS.ReactiveSystem {
    public executedEntityIds: number[][] = [];

    trigger(): ECS.TriggerOnEvent {
        return ECS.onAdded(ECS.allOf(TestComponentA));
    }

    executeReactive(entities: ECS.Entity[]): void {
        this.executedEntityIds.push(entities.map(entity => entity.eid));
    }
}

class RemovedReactiveSystem extends ECS.ReactiveSystem {
    public executedEntityIds: number[][] = [];

    trigger(): ECS.TriggerOnEvent {
        return ECS.onRemoved(ECS.allOf(TestComponentA));
    }

    executeReactive(entities: ECS.Entity[]): void {
        this.executedEntityIds.push(entities.map(entity => entity.eid));
    }
}

class AddedOrRemovedReactiveSystem extends ECS.ReactiveSystem {
    public executedEntityIds: number[][] = [];

    trigger(): ECS.TriggerOnEvent {
        return ECS.onAddedOrRemoved(ECS.allOf(TestComponentA));
    }

    executeReactive(entities: ECS.Entity[]): void {
        this.executedEntityIds.push(entities.map(entity => entity.eid));
    }
}

class FilteredAddedReactiveSystem extends ECS.ReactiveSystem {
    public executedEntityIds: number[][] = [];

    trigger(): ECS.TriggerOnEvent {
        return ECS.onAdded(ECS.allOf(TestComponentA));
    }

    protected ensure(): ECS.IMatcher {
        return ECS.allOf(TestComponentB);
    }

    protected exclude(): ECS.IMatcher {
        return ECS.allOf(TestComponentC);
    }

    executeReactive(entities: ECS.Entity[]): void {
        this.executedEntityIds.push(entities.map(entity => entity.eid));
    }
}

class SharedMatcherEnterSystem extends ECS.ComblockSystem {
    public enteredEntityIds: number[] = [];

    filter(): ECS.IMatcher {
        return ECS.allOf(TestComponentA);
    }

    entityEnter(entities: ECS.Entity[]): void {
        for (const entity of entities) {
            this.enteredEntityIds.push(entity.eid);
        }
    }

    update(_entities: ECS.Entity[]): void {
    }
}

class UpdateCountingAllASystem extends ECS.ComblockSystem {
    public updateCount = 0;

    filter(): ECS.IMatcher {
        return ECS.allOf(TestComponentA);
    }

    update(_entities: ECS.Entity[]): void {
        this.updateCount++;
    }
}

class ComplexMatcherTrackingSystem extends ECS.ComblockSystem {
    public enteredEntityIds: number[] = [];
    public removedEntityIds: number[] = [];

    filter(): ECS.IMatcher {
        return ECS.allOf(TestComponentA)
            .anyOf(TestComponentB, TestComponentC)
            .excludeOf(TestComponentE);
    }

    entityEnter(entities: ECS.Entity[]): void {
        for (const entity of entities) {
            this.enteredEntityIds.push(entity.eid);
        }
    }

    entityRemove(entities: ECS.Entity[]): void {
        for (const entity of entities) {
            this.removedEntityIds.push(entity.eid);
        }
    }

    update(_entities: ECS.Entity[]): void {
    }
}

let cachedTriggerCallCount = 0;

class CachedTriggerReactiveSystem extends ECS.ReactiveSystem {
    public executedEntityIds: number[] = [];

    trigger(): ECS.TriggerOnEvent {
        cachedTriggerCallCount++;
        return ECS.onAdded(ECS.allOf(TestComponentA));
    }

    executeReactive(entities: ECS.Entity[]): void {
        this.executedEntityIds.push(...entities.map(entity => entity.eid));
    }
}

function resetEcs(): void {
    ECS.clear();
    cachedTriggerCallCount = 0;
}

function createEntityWithComponents(...componentTypes: Array<ECS.ComponentType<ECS.IComponent>>): ECS.Entity {
    const entity = ECS.createEntity();
    for (const componentType of componentTypes) {
        entity.add(componentType);
    }
    return entity;
}

function sortedEntityIds(entities: ECS.Entity[]): number[] {
    return entities.map(entity => entity.eid).sort((a, b) => a - b);
}

function assertMatcherResult(matcher: ECS.IMatcher, expectedEntities: ECS.Entity[], message: string): void {
    assert.deepStrictEqual(
        sortedEntityIds(ECS.query(matcher)),
        sortedEntityIds(expectedEntities),
        message,
    );
}

function assertComponentCanBeReusedByOnlyOneEntity(): void {
    resetEcs();

    const firstEntity = ECS.createEntity();
    const removedComponent = firstEntity.add(TestComponentA);
    removedComponent.value = 7;

    firstEntity.remove(TestComponentA);

    const secondEntity = ECS.createEntity();
    const reusedComponent = secondEntity.add(TestComponentA);

    assert.strictEqual(reusedComponent, removedComponent, "removed component should be reused from the pool");
    assert.strictEqual(reusedComponent.value, 0, "reused component should have been reset before pooling");

    const firstEntityComponent = firstEntity.add(TestComponentA);

    assert.notStrictEqual(
        firstEntityComponent,
        reusedComponent,
        "a pooled component already attached to another entity must not also remain cached on the old entity",
    );
    assert.strictEqual(
        secondEntity.get(TestComponentA),
        reusedComponent,
        "second entity should keep its component after the old entity adds the same component type again",
    );
}

function assertDestroyResetsComponentsBeforePoolingEntity(): void {
    resetEcs();

    const entity = ECS.createEntity();
    const component = entity.add(TestComponentA);
    component.value = 11;
    const initCountBeforeDestroy = component.initCount;

    entity.destroy();

    assert.strictEqual(component.initCount, initCountBeforeDestroy + 1, "destroy should reset each removed component");
    assert.strictEqual(component.entityId, -1, "destroy should detach component from its entity");

    const nextEntity = ECS.createEntity();
    const nextComponent = nextEntity.add(TestComponentA);
    assert.strictEqual(nextComponent.value, 0, "destroyed entity component should be clean when reused");
}

function assertAnyOfGroupDoesNotDoubleCountEntity(): void {
    resetEcs();

    const system = new EnterCountingSystem();
    const entity = ECS.createEntity();

    entity.add(TestComponentA);
    system["execute"](1 / 60);

    entity.add(TestComponentB);
    system["execute"](1 / 60);

    assert.strictEqual(system.enterCount, 1, "adding another matching component should not re-enter same entity");
    assert.strictEqual(system.hasEntity(), true, "system should still have the entity");

    entity.remove(TestComponentA);
    system["execute"](1 / 60);

    assert.strictEqual(system.hasEntity(), true, "entity should remain matched while it still has another anyOf component");
}

function assertFirstUpdateOnlySystemRunsWithoutEntityEnter(): void {
    resetEcs();

    const system = new FirstUpdateOnlySystem();
    ECS.createEntityWithComp(TestComponentA);

    assert.doesNotThrow(() => system["execute"](1 / 60), "firstUpdate-only systems should execute without entityEnter");
    assert.strictEqual(system.firstUpdateCount, 1, "firstUpdate should run once");
    assert.strictEqual(system.updateCount, 1, "update should run after firstUpdate in the same frame");

    system["execute"](1 / 60);
    assert.strictEqual(system.firstUpdateCount, 1, "firstUpdate should not run more than once");
    assert.strictEqual(system.updateCount, 2, "update should continue on later frames");
}

function assertExistingEntitiesCanUseLateRegisteredComponents(): void {
    resetEcs();

    const entity = ECS.createEntity();
    for (let i = 0; i < 28; i++) {
        class FillerComponent extends ECS.Component {
            init(): void {
            }
        }

        ECS.register(`EcsCoreTestFiller${i}`)(FillerComponent);
    }
    ECS.register("EcsCoreTestD")(TestComponentD);

    entity.add(TestComponentD);

    const matchedEntities = ECS.query(ECS.allOf(TestComponentD));
    assert.ok(
        matchedEntities.includes(entity),
        "old entities should match queries after adding later registered components",
    );
}

function assertReusedEntityGetsFreshEid(): void {
    resetEcs();

    const entity = ECS.createEntity();
    const oldEid = entity.eid;

    entity.destroy();

    const reusedEntity = ECS.createEntity();

    assert.notStrictEqual(
        reusedEntity.eid,
        oldEid,
        "pooled entities should get a fresh eid so stale EntityLink ids cannot resolve to a new entity",
    );
    assert.strictEqual(ECS.getEntityByEid(oldEid), undefined, "destroyed entity id should stay invalid");
}

function assertMatcherIndicesAreDistinct(): void {
    resetEcs();

    const matcher = ECS.allOf(TestComponentA).excludeOf(TestComponentA);

    assert.deepStrictEqual(
        matcher.indices,
        [TestComponentA.tid],
        "matcher indices should not register the same component listener more than once",
    );
}

function assertMatcherKeyUpdatesAfterChainingMoreRules(): void {
    resetEcs();

    const matcher = ECS.allOf(TestComponentA);
    const keyBeforeExclude = matcher.key;

    matcher.excludeOf(TestComponentB);

    assert.notStrictEqual(matcher.key, keyBeforeExclude, "matcher key should update after adding another rule");
    assert.ok(matcher.key.indexOf("excludeOf") >= 0, "matcher key should include newly chained rules");
}

function assertMatcherBasicCombinationMatrix(): void {
    resetEcs();

    const empty = ECS.createEntity();
    const onlyA = createEntityWithComponents(TestComponentA);
    const onlyB = createEntityWithComponents(TestComponentB);
    const onlyC = createEntityWithComponents(TestComponentC);
    const ab = createEntityWithComponents(TestComponentA, TestComponentB);
    const ac = createEntityWithComponents(TestComponentA, TestComponentC);
    const bc = createEntityWithComponents(TestComponentB, TestComponentC);
    const abc = createEntityWithComponents(TestComponentA, TestComponentB, TestComponentC);

    assertMatcherResult(
        ECS.allOf(TestComponentA),
        [onlyA, ab, ac, abc],
        "allOf(A) should match entities containing A and allow extra components",
    );
    assertMatcherResult(
        ECS.allOf(TestComponentA, TestComponentB),
        [ab, abc],
        "allOf(A, B) should require both components",
    );
    assertMatcherResult(
        ECS.anyOf(TestComponentA, TestComponentB),
        [onlyA, onlyB, ab, ac, bc, abc],
        "anyOf(A, B) should match entities containing either component once",
    );
    assertMatcherResult(
        ECS.excludeOf(TestComponentA),
        [empty, onlyB, onlyC, bc],
        "standalone excludeOf(A) should scan existing entities without A",
    );
    assertMatcherResult(
        ECS.allOf(TestComponentA).excludeOf(TestComponentC),
        [onlyA, ab],
        "allOf(A).excludeOf(C) should keep A entities that do not contain C",
    );
    assertMatcherResult(
        ECS.anyOf(TestComponentA, TestComponentB).excludeOf(TestComponentC),
        [onlyA, onlyB, ab],
        "anyOf(A, B).excludeOf(C) should apply exclusion after the anyOf match",
    );
    assertMatcherResult(
        ECS.allOf(TestComponentA).anyOf(TestComponentB, TestComponentC),
        [ab, ac, abc],
        "allOf(A).anyOf(B, C) should require A plus at least one of B/C",
    );
    assertMatcherResult(
        ECS.allOf(TestComponentA).anyOf(TestComponentB, TestComponentC).excludeOf(TestComponentC),
        [ab],
        "allOf(A).anyOf(B, C).excludeOf(C) should combine all rules with AND semantics",
    );
}

function assertMatcherDuplicateArgumentsAreIdempotent(): void {
    resetEcs();

    const onlyA = createEntityWithComponents(TestComponentA);
    const onlyB = createEntityWithComponents(TestComponentB);
    const ab = createEntityWithComponents(TestComponentA, TestComponentB);
    const ac = createEntityWithComponents(TestComponentA, TestComponentC);

    assertMatcherResult(
        ECS.allOf(TestComponentA, TestComponentA),
        [onlyA, ab, ac],
        "duplicate allOf arguments should behave like one argument",
    );
    assertMatcherResult(
        ECS.anyOf(TestComponentB, TestComponentB),
        [onlyB, ab],
        "duplicate anyOf arguments should behave like one argument",
    );
    assertMatcherResult(
        ECS.excludeOf(TestComponentC, TestComponentC),
        [onlyA, onlyB, ab],
        "duplicate excludeOf arguments should behave like one argument",
    );

    const matcher = ECS.allOf(TestComponentA, TestComponentA)
        .anyOf(TestComponentB, TestComponentB)
        .excludeOf(TestComponentC, TestComponentC);
    assert.deepStrictEqual(
        matcher.indices,
        [TestComponentA.tid, TestComponentB.tid, TestComponentC.tid].sort((a, b) => a - b),
        "duplicate arguments across chained rules should still register each component listener once",
    );
}

function assertMatcherArgumentOrderIsStableWithinEachRule(): void {
    resetEcs();

    const ab = createEntityWithComponents(TestComponentA, TestComponentB);
    const ac = createEntityWithComponents(TestComponentA, TestComponentC);
    const abc = createEntityWithComponents(TestComponentA, TestComponentB, TestComponentC);
    createEntityWithComponents(TestComponentB, TestComponentE);

    ECS.query(ECS.allOf(TestComponentA, TestComponentB));
    ECS.query(ECS.allOf(TestComponentB, TestComponentA));
    assert.strictEqual(ECS.groupCount(), 1, "allOf(A, B) and allOf(B, A) should reuse the same group");

    ECS.query(ECS.anyOf(TestComponentA, TestComponentB));
    ECS.query(ECS.anyOf(TestComponentB, TestComponentA));
    assert.strictEqual(ECS.groupCount(), 2, "anyOf(A, B) and anyOf(B, A) should reuse the same group");

    ECS.query(ECS.excludeOf(TestComponentA, TestComponentB));
    ECS.query(ECS.excludeOf(TestComponentB, TestComponentA));
    assert.strictEqual(ECS.groupCount(), 3, "excludeOf(A, B) and excludeOf(B, A) should reuse the same group");

    const canonical = ECS.allOf(TestComponentA).anyOf(TestComponentB, TestComponentC).excludeOf(TestComponentE);
    const swappedArgs = ECS.allOf(TestComponentA).anyOf(TestComponentC, TestComponentB).excludeOf(TestComponentE);
    assertMatcherResult(canonical, [ab, ac, abc], "canonical chained matcher should match expected entities");
    assertMatcherResult(swappedArgs, [ab, ac, abc], "swapping args inside anyOf should not change results");
    assert.strictEqual(ECS.groupCount(), 4, "equivalent chained matchers with swapped args should reuse one group");
}

function assertMatcherEquivalentRuleOrdersStillMatchTheSameEntities(): void {
    resetEcs();

    const ab = createEntityWithComponents(TestComponentA, TestComponentB);
    const ac = createEntityWithComponents(TestComponentA, TestComponentC);
    const abc = createEntityWithComponents(TestComponentA, TestComponentB, TestComponentC);
    createEntityWithComponents(TestComponentA, TestComponentB, TestComponentE);
    createEntityWithComponents(TestComponentB, TestComponentC);

    const canonical = ECS.allOf(TestComponentA).anyOf(TestComponentB, TestComponentC).excludeOf(TestComponentE);
    const reordered = ECS.anyOf(TestComponentB, TestComponentC).excludeOf(TestComponentE).allOf(TestComponentA);

    assertMatcherResult(canonical, [ab, ac, abc], "canonical chained matcher should match A plus B/C without E");
    assertMatcherResult(reordered, [ab, ac, abc], "reordering chained AND rules should not change matcher semantics");
}

function assertOnlyOfMatchesExactlyTheRequestedRegisteredComponents(): void {
    resetEcs();

    const onlyA = createEntityWithComponents(TestComponentA);
    const ab = createEntityWithComponents(TestComponentA, TestComponentB);
    const onlyB = createEntityWithComponents(TestComponentB);
    ECS.createEntity();

    assertMatcherResult(
        ECS.onlyOf(TestComponentA),
        [onlyA],
        "onlyOf(A) should require A and reject entities with any other registered component",
    );
    assertMatcherResult(
        ECS.onlyOf(TestComponentA, TestComponentB),
        [ab],
        "onlyOf(A, B) should match exactly A/B and reject subsets or supersets",
    );

    onlyA.add(TestComponentB);
    assertMatcherResult(ECS.onlyOf(TestComponentA), [], "adding any extra registered component should leave onlyOf(A)");

    onlyA.remove(TestComponentB);
    assertMatcherResult(ECS.onlyOf(TestComponentA), [onlyA], "removing the extra component should re-enter onlyOf(A)");

    onlyA.add(TestComponentC);
    assertMatcherResult(ECS.onlyOf(TestComponentA), [], "onlyOf(A) should also reject a different extra component");

    onlyA.remove(TestComponentC);
    assertMatcherResult(ECS.onlyOf(TestComponentA), [onlyA], "onlyOf(A) should recover after the different extra component is removed");

    assertMatcherResult(ECS.anyOf(TestComponentB).excludeOf(TestComponentA), [onlyB], "onlyOf changes should not corrupt other groups");
}

function assertComplexMatcherTransitionsDoNotDuplicateEnterOrRemove(): void {
    resetEcs();

    const root = new ECS.RootSystem();
    const system = new ComplexMatcherTrackingSystem();
    root.add(system);

    const entity = ECS.createEntity();

    entity.add(TestComponentA);
    root.execute(1 / 60);
    assert.deepStrictEqual(system.enteredEntityIds, [], "A alone should not enter A && (B || C) && !E");

    entity.add(TestComponentB);
    root.execute(1 / 60);
    assert.deepStrictEqual(system.enteredEntityIds, [entity.eid], "adding B should enter the complex matcher");

    entity.add(TestComponentC);
    root.execute(1 / 60);
    assert.deepStrictEqual(system.enteredEntityIds, [entity.eid], "adding C while B still matches should not re-enter");

    entity.remove(TestComponentB);
    root.execute(1 / 60);
    assert.deepStrictEqual(system.removedEntityIds, [], "removing B while C still matches should not remove");

    entity.add(TestComponentE);
    root.execute(1 / 60);
    assert.deepStrictEqual(system.removedEntityIds, [entity.eid], "adding excluded E should remove the entity");

    entity.remove(TestComponentE);
    root.execute(1 / 60);
    assert.deepStrictEqual(system.enteredEntityIds, [entity.eid, entity.eid], "removing excluded E should re-enter the entity");

    entity.remove(TestComponentC);
    root.execute(1 / 60);
    assert.deepStrictEqual(system.removedEntityIds, [entity.eid, entity.eid], "removing the last anyOf component should remove the entity");
}

function assertEquivalentMatchersShareGroupAndKeepSeparateEnterBuffers(): void {
    resetEcs();

    const root = new ECS.RootSystem();
    const firstSystem = new SharedMatcherEnterSystem();
    const secondSystem = new SharedMatcherEnterSystem();
    root.add(firstSystem).add(secondSystem);

    assert.strictEqual(ECS.groupCount(), 1, "equivalent system matchers should reuse one cached group");

    const entity = ECS.createEntity();
    entity.add(TestComponentA);
    root.execute(1 / 60);

    assert.deepStrictEqual(firstSystem.enteredEntityIds, [entity.eid], "first system should receive its own enter event");
    assert.deepStrictEqual(secondSystem.enteredEntityIds, [entity.eid], "second system should receive its own enter event");
}

function assertRootSystemClearStopsExecutingDestroyedSystems(): void {
    resetEcs();

    const root = new ECS.RootSystem();
    const system = new UpdateCountingAllASystem();
    root.add(system);
    root.clear();

    ECS.createEntityWithComp(TestComponentA);
    root.execute(1 / 60);

    assert.strictEqual(system.updateCount, 0, "cleared root systems should not continue executing old systems");
}

function assertRootSystemClearDetachesEnterRemoveWatchers(): void {
    resetEcs();

    const root = new ECS.RootSystem();
    const system = new SharedMatcherEnterSystem();
    root.add(system);
    root.clear();

    const entity = ECS.createEntity();
    entity.add(TestComponentA);
    system["execute"](1 / 60);

    assert.deepStrictEqual(
        system.enteredEntityIds,
        [],
        "destroyed systems should not keep group enter watchers that collect future entities",
    );
}

function assertSystemsCreatedAfterEntitiesSeeExistingMatches(): void {
    resetEcs();

    ECS.createEntityWithComp(TestComponentA);
    const system = new FirstUpdateOnlySystem();

    system["execute"](1 / 60);

    assert.strictEqual(system.firstUpdateCount, 1, "systems created after entities should see existing matching entities");
    assert.strictEqual(system.updateCount, 1, "systems created after entities should update existing matching entities");
}

function assertQuerySingleHandlesNoneOneAndMany(): void {
    resetEcs();

    assert.strictEqual(ECS.querySingle(ECS.allOf(TestComponentA)), null, "querySingle should return null when no entity matches");

    const entity = ECS.createEntity();
    entity.add(TestComponentA);
    assert.strictEqual(ECS.querySingle(ECS.allOf(TestComponentA)), entity, "querySingle should return the matching entity");

    const other = ECS.createEntity();
    other.add(TestComponentA);
    assert.throws(
        () => ECS.querySingle(ECS.allOf(TestComponentA)),
        /期望最多只有一个实体/,
        "querySingle should throw when more than one entity matches",
    );
}

function assertDestroySystemDestroysMatchingEntitiesAtCleanupPoint(): void {
    resetEcs();

    const root = new ECS.RootSystem();
    root.add(new ECS.DestroySystem(ECS.allOf(TestComponentA)));

    const first = ECS.createEntity();
    first.add(TestComponentA);
    const second = ECS.createEntity();
    second.add(TestComponentA);
    const survivor = ECS.createEntity();
    survivor.add(TestComponentB);

    root.execute(1 / 60);

    assert.strictEqual(ECS.getEntityByEid(first.eid), undefined, "destroy system should destroy first matching entity");
    assert.strictEqual(ECS.getEntityByEid(second.eid), undefined, "destroy system should destroy second matching entity");
    assert.strictEqual(ECS.getEntityByEid(survivor.eid), survivor, "destroy system should leave non-matching entities alive");
}

function assertRemoveComponentSystemCleansMatchingComponent(): void {
    resetEcs();

    const root = new ECS.RootSystem();
    root.add(new ECS.RemoveComponentSystem(ECS.allOf(TestComponentA, TestComponentB), TestComponentA));

    const entity = ECS.createEntity();
    entity.add(TestComponentA);
    entity.add(TestComponentB);
    const survivor = ECS.createEntity();
    survivor.add(TestComponentA);

    root.execute(1 / 60);

    assert.strictEqual(entity.has(TestComponentA), false, "remove component system should remove the configured component");
    assert.strictEqual(entity.has(TestComponentB), true, "remove component system should leave other components");
    assert.strictEqual(ECS.getEntityByEid(entity.eid), entity, "remove component system should not destroy the entity");
    assert.strictEqual(survivor.has(TestComponentA), true, "remove component system should ignore entities outside its matcher");
}

function assertReactiveSystemCachesTrigger(): void {
    resetEcs();

    const root = new ECS.RootSystem();
    const system = new CachedTriggerReactiveSystem();
    root.add(system);

    const first = ECS.createEntityWithComp(TestComponentA);
    root.execute(1 / 60);

    const second = ECS.createEntityWithComp(TestComponentA);
    root.execute(1 / 60);

    assert.strictEqual(cachedTriggerCallCount, 1, "reactive trigger should be cached instead of rebuilt on every event");
    assert.deepStrictEqual(system.executedEntityIds, [first.entityId, second.entityId]);
}

function assertReactiveSystemRunsForAddedEntitiesOnce(): void {
    resetEcs();

    const root = new ECS.RootSystem();
    const system = new AddedReactiveSystem();
    root.add(system);

    const firstEntity = ECS.createEntityWithComp(TestComponentA);
    const secondEntity = ECS.createEntityWithComp(TestComponentA);

    root.execute(1 / 60);
    root.execute(1 / 60);

    assert.deepStrictEqual(
        system.executedEntityIds,
        [[firstEntity.entityId, secondEntity.entityId]],
        "reactive systems should execute once for entities added to the trigger matcher",
    );
}

function assertReactiveSystemRunsForRemovedEntities(): void {
    resetEcs();

    const root = new ECS.RootSystem();
    const system = new RemovedReactiveSystem();
    root.add(system);

    const entity = ECS.createEntity();
    entity.add(TestComponentA);
    root.execute(1 / 60);

    entity.remove(TestComponentA);
    root.execute(1 / 60);

    assert.deepStrictEqual(
        system.executedEntityIds,
        [[entity.eid]],
        "reactive systems should execute for entities removed from the trigger matcher",
    );
}

function assertReactiveSystemRunsForAddedOrRemovedEntities(): void {
    resetEcs();

    const root = new ECS.RootSystem();
    const system = new AddedOrRemovedReactiveSystem();
    root.add(system);

    const entity = ECS.createEntity();
    entity.add(TestComponentA);
    root.execute(1 / 60);

    entity.remove(TestComponentA);
    root.execute(1 / 60);

    assert.deepStrictEqual(
        system.executedEntityIds,
        [[entity.eid], [entity.eid]],
        "reactive systems should execute for both enter and remove trigger events",
    );
}

function assertReactiveSystemFiltersCollectedEntities(): void {
    resetEcs();

    const root = new ECS.RootSystem();
    const system = new FilteredAddedReactiveSystem();
    root.add(system);

    const included = ECS.createEntity();
    included.add(TestComponentB);
    included.add(TestComponentA);

    const missingEnsure = ECS.createEntity();
    missingEnsure.add(TestComponentA);

    const excluded = ECS.createEntity();
    excluded.add(TestComponentB);
    excluded.add(TestComponentC);
    excluded.add(TestComponentA);

    root.execute(1 / 60);

    assert.deepStrictEqual(
        system.executedEntityIds,
        [[included.eid]],
        "ensure and exclude should filter collected reactive entities before execution",
    );
}

const testCases: Array<[string, () => void]> = [
    ["component removed to pool is not cached on the old entity", assertComponentCanBeReusedByOnlyOneEntity],
    ["entity destroy resets components before pooling", assertDestroyResetsComponentsBeforePoolingEntity],
    ["anyOf group does not double count the same entity", assertAnyOfGroupDoesNotDoubleCountEntity],
    ["firstUpdate-only system runs without entityEnter", assertFirstUpdateOnlySystemRunsWithoutEntityEnter],
    ["existing entities can use late registered components", assertExistingEntitiesCanUseLateRegisteredComponents],
    ["reused entity gets a fresh eid", assertReusedEntityGetsFreshEid],
    ["matcher indices are distinct", assertMatcherIndicesAreDistinct],
    ["matcher key updates after chaining more rules", assertMatcherKeyUpdatesAfterChainingMoreRules],
    ["matcher basic combination matrix", assertMatcherBasicCombinationMatrix],
    ["matcher duplicate arguments are idempotent", assertMatcherDuplicateArgumentsAreIdempotent],
    ["matcher argument order is stable within each rule", assertMatcherArgumentOrderIsStableWithinEachRule],
    ["matcher equivalent rule orders still match the same entities", assertMatcherEquivalentRuleOrdersStillMatchTheSameEntities],
    ["onlyOf matches exactly the requested registered components", assertOnlyOfMatchesExactlyTheRequestedRegisteredComponents],
    ["complex matcher transitions do not duplicate enter or remove", assertComplexMatcherTransitionsDoNotDuplicateEnterOrRemove],
    ["equivalent matchers share group and keep separate enter buffers", assertEquivalentMatchersShareGroupAndKeepSeparateEnterBuffers],
    ["root system clear stops executing destroyed systems", assertRootSystemClearStopsExecutingDestroyedSystems],
    ["root system clear detaches enter remove watchers", assertRootSystemClearDetachesEnterRemoveWatchers],
    ["systems created after entities see existing matches", assertSystemsCreatedAfterEntitiesSeeExistingMatches],
    ["querySingle handles none one and many", assertQuerySingleHandlesNoneOneAndMany],
    ["destroy system destroys matching entities at cleanup point", assertDestroySystemDestroysMatchingEntitiesAtCleanupPoint],
    ["remove component system cleans matching component", assertRemoveComponentSystemCleansMatchingComponent],
    ["reactive system caches trigger", assertReactiveSystemCachesTrigger],
    ["reactive system runs for added entities once", assertReactiveSystemRunsForAddedEntitiesOnce],
    ["reactive system runs for removed entities", assertReactiveSystemRunsForRemovedEntities],
    ["reactive system runs for added or removed entities", assertReactiveSystemRunsForAddedOrRemovedEntities],
    ["reactive system filters collected entities", assertReactiveSystemFiltersCollectedEntities],
];

const failures: string[] = [];

for (const [name, run] of testCases) {
    try {
        run();
        console.log(`ok - ${name}`);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.push(`${name}: ${message}`);
        console.error(`not ok - ${name}`);
        console.error(error);
    }
}

if (failures.length > 0) {
    throw new Error(`ecs-core.test failed:\n${failures.join("\n")}`);
}

console.log("ecs-core.test passed");
