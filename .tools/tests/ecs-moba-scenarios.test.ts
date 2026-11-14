import * as assert from "assert";
import { ECS } from "../../runtime";

class MobaIdentityComponent extends ECS.Component {
    id = "";

    init(): void {
        this.id = "";
    }
}

class MobaPositionComponent extends ECS.Component {
    x = 0;
    y = 0;

    init(): void {
        this.x = 0;
        this.y = 0;
    }
}

class MobaVelocityComponent extends ECS.Component {
    x = 0;
    y = 0;

    init(): void {
        this.x = 0;
        this.y = 0;
    }
}

class MobaTeamComponent extends ECS.Component {
    id = 0;

    init(): void {
        this.id = 0;
    }
}

class MobaHealthComponent extends ECS.Component {
    current = 0;
    max = 0;

    init(): void {
        this.current = 0;
        this.max = 0;
    }
}

class MobaAttackComponent extends ECS.Component {
    range = 0;
    damage = 0;
    cooldown = 0;
    cooldownRemaining = 0;

    init(): void {
        this.range = 0;
        this.damage = 0;
        this.cooldown = 0;
        this.cooldownRemaining = 0;
    }
}

class MobaStunComponent extends ECS.Component {
    remaining = 0;

    init(): void {
        this.remaining = 0;
    }
}

class MobaSlowComponent extends ECS.Component {
    remaining = 0;
    multiplier = 1;

    init(): void {
        this.remaining = 0;
        this.multiplier = 1;
    }
}

class MobaDeadComponent extends ECS.Component {
    init(): void {
    }
}

class MobaInvisibleComponent extends ECS.Component {
    init(): void {
    }
}

class MobaRevealedComponent extends ECS.Component {
    init(): void {
    }
}

class MobaUntargetableComponent extends ECS.Component {
    init(): void {
    }
}

class MobaInvulnerableComponent extends ECS.Component {
    init(): void {
    }
}

class MobaShieldComponent extends ECS.Component {
    amount = 0;

    init(): void {
        this.amount = 0;
    }
}

class MobaLifestealComponent extends ECS.Component {
    percent = 0;

    init(): void {
        this.percent = 0;
    }
}

class MobaReflectDamageComponent extends ECS.Component {
    amount = 0;

    init(): void {
        this.amount = 0;
    }
}

class MobaRespawnComponent extends ECS.Component {
    remaining = 0;
    spawnX = 0;
    spawnY = 0;

    init(): void {
        this.remaining = 0;
        this.spawnX = 0;
        this.spawnY = 0;
    }
}

class MobaProjectileComponent extends ECS.Component {
    sourceEid = -1;
    targetEid = -1;
    speed = 0;
    damage = 0;

    init(): void {
        this.sourceEid = -1;
        this.targetEid = -1;
        this.speed = 0;
        this.damage = 0;
    }
}

class MobaDamageRequestComponent extends ECS.Component {
    sourceEid = -1;
    targetEid = -1;
    amount = 0;

    init(): void {
        this.sourceEid = -1;
        this.targetEid = -1;
        this.amount = 0;
    }
}

class MobaCastRequestComponent extends ECS.Component {
    casterEid = -1;
    targetEid = -1;
    cost = 0;
    range = 0;
    damage = 0;
    projectileSpeed = 0;
    cooldown = 0;
    skillId = "";

    init(): void {
        this.casterEid = -1;
        this.targetEid = -1;
        this.cost = 0;
        this.range = 0;
        this.damage = 0;
        this.projectileSpeed = 0;
        this.cooldown = 0;
        this.skillId = "";
    }
}

class MobaManaComponent extends ECS.Component {
    current = 0;

    init(): void {
        this.current = 0;
    }
}

class MobaSkillCooldownComponent extends ECS.Component {
    remainingBySkill: Record<string, number> = {};

    init(): void {
        this.remainingBySkill = {};
    }
}

type MobaBuffState = {
    stacks: number;
    remaining: number;
    priority: number;
    dispellable: boolean;
};

class MobaBuffStateComponent extends ECS.Component {
    buffs: Record<string, MobaBuffState> = {};

    init(): void {
        this.buffs = {};
    }
}

class MobaBuffApplyRequestComponent extends ECS.Component {
    targetEid = -1;
    buffId = "";
    stackDelta = 0;
    maxStacks = 0;
    remaining = 0;
    priority = 0;
    dispellable = true;

    init(): void {
        this.targetEid = -1;
        this.buffId = "";
        this.stackDelta = 0;
        this.maxStacks = 0;
        this.remaining = 0;
        this.priority = 0;
        this.dispellable = true;
    }
}

class MobaDispelRequestComponent extends ECS.Component {
    targetEid = -1;
    maxPriority = 0;

    init(): void {
        this.targetEid = -1;
        this.maxPriority = 0;
    }
}

class MobaMoveInputRequestComponent extends ECS.Component {
    unitId = "";
    dx = 0;
    dy = 0;

    init(): void {
        this.unitId = "";
        this.dx = 0;
        this.dy = 0;
    }
}

class MobaUnitEntity extends ECS.Entity {
    MobaIdentity!: MobaIdentityComponent;
    MobaPosition!: MobaPositionComponent;
    MobaVelocity!: MobaVelocityComponent;
    MobaTeam!: MobaTeamComponent;
    MobaHealth!: MobaHealthComponent;
    MobaAttack!: MobaAttackComponent;
    MobaStun!: MobaStunComponent;
    MobaSlow!: MobaSlowComponent;
    MobaDead!: MobaDeadComponent;
    MobaRespawn!: MobaRespawnComponent;
    MobaMana!: MobaManaComponent;
    MobaSkillCooldown!: MobaSkillCooldownComponent;
    MobaShield!: MobaShieldComponent;
    MobaLifesteal!: MobaLifestealComponent;
    MobaReflectDamage!: MobaReflectDamageComponent;
    MobaBuffState!: MobaBuffStateComponent;
}

ECS.register("MobaIdentity")(MobaIdentityComponent);
ECS.register("MobaPosition")(MobaPositionComponent);
ECS.register("MobaVelocity")(MobaVelocityComponent);
ECS.register("MobaTeam")(MobaTeamComponent);
ECS.register("MobaHealth")(MobaHealthComponent);
ECS.register("MobaAttack")(MobaAttackComponent);
ECS.register("MobaStun")(MobaStunComponent);
ECS.register("MobaSlow")(MobaSlowComponent);
ECS.register("MobaDead")(MobaDeadComponent);
ECS.register("MobaInvisible")(MobaInvisibleComponent);
ECS.register("MobaRevealed")(MobaRevealedComponent);
ECS.register("MobaUntargetable")(MobaUntargetableComponent);
ECS.register("MobaInvulnerable")(MobaInvulnerableComponent);
ECS.register("MobaShield")(MobaShieldComponent);
ECS.register("MobaLifesteal")(MobaLifestealComponent);
ECS.register("MobaReflectDamage")(MobaReflectDamageComponent);
ECS.register("MobaRespawn")(MobaRespawnComponent);
ECS.register("MobaProjectile")(MobaProjectileComponent);
ECS.register("MobaDamageRequest")(MobaDamageRequestComponent);
ECS.register("MobaCastRequest")(MobaCastRequestComponent);
ECS.register("MobaMana")(MobaManaComponent);
ECS.register("MobaSkillCooldown")(MobaSkillCooldownComponent);
ECS.register("MobaBuffState")(MobaBuffStateComponent);
ECS.register("MobaBuffApplyRequest")(MobaBuffApplyRequestComponent);
ECS.register("MobaDispelRequest")(MobaDispelRequestComponent);
ECS.register("MobaMoveInputRequest")(MobaMoveInputRequestComponent);

class MobaStunTimerSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaStunComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const entity of entities) {
            const stun = entity.get(MobaStunComponent);
            stun.remaining -= this.dt;
            if (stun.remaining <= 0) {
                entity.remove(MobaStunComponent);
            }
        }
    }
}

class MobaMovementSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaPositionComponent, MobaVelocityComponent)
            .excludeOf(MobaStunComponent, MobaDeadComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const entity of entities) {
            const position = entity.get(MobaPositionComponent);
            const velocity = entity.get(MobaVelocityComponent);
            const multiplier = entity.has(MobaSlowComponent) ? entity.get(MobaSlowComponent).multiplier : 1;
            position.x += velocity.x * multiplier * this.dt;
            position.y += velocity.y * multiplier * this.dt;
        }
    }
}

class MobaSlowTimerSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaSlowComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const entity of entities) {
            const slow = entity.get(MobaSlowComponent);
            slow.remaining -= this.dt;
            if (slow.remaining <= 0) {
                entity.remove(MobaSlowComponent);
            }
        }
    }
}

class MobaAttackSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaPositionComponent, MobaTeamComponent, MobaAttackComponent)
            .excludeOf(MobaDeadComponent, MobaStunComponent);
    }

    update(entities: ECS.Entity[]): void {
        const targets = ECS.query<MobaUnitEntity>(
            ECS.allOf(MobaPositionComponent, MobaTeamComponent, MobaHealthComponent).excludeOf(MobaDeadComponent),
        );
        for (const attacker of entities as MobaUnitEntity[]) {
            const attack = attacker.MobaAttack;
            if (attack.cooldownRemaining > 0) {
                attack.cooldownRemaining = Math.max(0, attack.cooldownRemaining - this.dt);
            }
            if (attack.cooldownRemaining > 0) {
                continue;
            }

            const target = findNearestEnemy(attacker, targets, attack.range);
            if (!target) {
                continue;
            }

            createDamageRequest(attacker.eid, target.eid, attack.damage);
            attack.cooldownRemaining = attack.cooldown;
        }
    }
}

class MobaDamageSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaDamageRequestComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const requestEntity of entities) {
            const request = requestEntity.get(MobaDamageRequestComponent);
            const target = ECS.getEntityByEid<MobaUnitEntity>(request.targetEid);
            if (!target || target.has(MobaDeadComponent) || !target.has(MobaHealthComponent)) {
                continue;
            }
            if (target.has(MobaInvulnerableComponent)) {
                continue;
            }

            let remainingDamage = request.amount;
            if (target.has(MobaShieldComponent) && target.MobaShield.amount > 0) {
                const absorbed = Math.min(target.MobaShield.amount, remainingDamage);
                target.MobaShield.amount -= absorbed;
                remainingDamage -= absorbed;
            }

            const healthDamage = Math.max(0, remainingDamage);
            if (healthDamage > 0) {
                target.MobaHealth.current = Math.max(0, target.MobaHealth.current - healthDamage);
            }

            const source = ECS.getEntityByEid<MobaUnitEntity>(request.sourceEid);
            if (source && source.has(MobaHealthComponent) && !source.has(MobaDeadComponent)) {
                if (healthDamage > 0 && source.has(MobaLifestealComponent)) {
                    source.MobaHealth.current = Math.min(
                        source.MobaHealth.max,
                        source.MobaHealth.current + healthDamage * source.MobaLifesteal.percent,
                    );
                }
                if (healthDamage > 0 && target.has(MobaReflectDamageComponent)) {
                    source.MobaHealth.current = Math.max(0, source.MobaHealth.current - target.MobaReflectDamage.amount);
                }
            }
        }
    }
}

class MobaDeathSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaHealthComponent).excludeOf(MobaDeadComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const entity of entities as MobaUnitEntity[]) {
            if (entity.MobaHealth.current <= 0) {
                entity.add(MobaDeadComponent);
            }
        }
    }
}

class MobaRespawnSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaDeadComponent, MobaRespawnComponent, MobaHealthComponent, MobaPositionComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const entity of entities as MobaUnitEntity[]) {
            entity.MobaRespawn.remaining -= this.dt;
            if (entity.MobaRespawn.remaining > 0) {
                continue;
            }
            entity.MobaPosition.x = entity.MobaRespawn.spawnX;
            entity.MobaPosition.y = entity.MobaRespawn.spawnY;
            entity.MobaHealth.current = entity.MobaHealth.max;
            entity.remove(MobaDeadComponent);
            entity.remove(MobaRespawnComponent);
        }
    }
}

class MobaProjectileSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaPositionComponent, MobaProjectileComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const projectileEntity of entities) {
            const projectile = projectileEntity.get(MobaProjectileComponent);
            const target = ECS.getEntityByEid<MobaUnitEntity>(projectile.targetEid);
            if (!target || target.has(MobaDeadComponent) || !target.has(MobaPositionComponent)) {
                projectileEntity.destroy();
                continue;
            }

            const position = projectileEntity.get(MobaPositionComponent);
            const targetPosition = target.MobaPosition;
            const dx = targetPosition.x - position.x;
            const dy = targetPosition.y - position.y;
            const distance = Math.hypot(dx, dy);
            const step = projectile.speed * this.dt;
            if (distance <= step || distance === 0) {
                createDamageRequest(projectile.sourceEid, projectile.targetEid, projectile.damage);
                projectileEntity.destroy();
                continue;
            }

            position.x += dx / distance * step;
            position.y += dy / distance * step;
        }
    }
}

class MobaCooldownSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaSkillCooldownComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const entity of entities) {
            const cooldown = entity.get(MobaSkillCooldownComponent);
            for (const skillId of Object.keys(cooldown.remainingBySkill)) {
                cooldown.remainingBySkill[skillId] = Math.max(0, cooldown.remainingBySkill[skillId] - this.dt);
            }
        }
    }
}

class MobaCastSkillSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaCastRequestComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const requestEntity of entities) {
            const request = requestEntity.get(MobaCastRequestComponent);
            const caster = ECS.getEntityByEid<MobaUnitEntity>(request.casterEid);
            const target = ECS.getEntityByEid<MobaUnitEntity>(request.targetEid);
            if (!canCast(caster, target, request)) {
                continue;
            }

            caster.MobaMana.current -= request.cost;
            caster.MobaSkillCooldown.remainingBySkill[request.skillId] = request.cooldown;
            createProjectile(caster, target, request.projectileSpeed, request.damage);
        }
    }
}

class MobaBuffApplySystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaBuffApplyRequestComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const requestEntity of entities) {
            const request = requestEntity.get(MobaBuffApplyRequestComponent);
            const target = ECS.getEntityByEid<MobaUnitEntity>(request.targetEid);
            if (!target || target.has(MobaDeadComponent)) {
                continue;
            }
            const buffState = target.has(MobaBuffStateComponent)
                ? target.MobaBuffState
                : target.add(MobaBuffStateComponent);
            const existing = buffState.buffs[request.buffId];
            buffState.buffs[request.buffId] = {
                stacks: Math.min(request.maxStacks, (existing?.stacks || 0) + request.stackDelta),
                remaining: Math.max(existing?.remaining || 0, request.remaining),
                priority: Math.max(existing?.priority || 0, request.priority),
                dispellable: existing ? existing.dispellable && request.dispellable : request.dispellable,
            };
        }
    }
}

class MobaDispelSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaDispelRequestComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const requestEntity of entities) {
            const request = requestEntity.get(MobaDispelRequestComponent);
            const target = ECS.getEntityByEid<MobaUnitEntity>(request.targetEid);
            if (!target || !target.has(MobaBuffStateComponent)) {
                continue;
            }
            for (const buffId of Object.keys(target.MobaBuffState.buffs)) {
                const buff = target.MobaBuffState.buffs[buffId];
                if (buff.dispellable && buff.priority <= request.maxPriority) {
                    delete target.MobaBuffState.buffs[buffId];
                }
            }
        }
    }
}

class MobaBuffTimerSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaBuffStateComponent);
    }

    update(entities: ECS.Entity[]): void {
        for (const entity of entities as MobaUnitEntity[]) {
            for (const buffId of Object.keys(entity.MobaBuffState.buffs)) {
                const buff = entity.MobaBuffState.buffs[buffId];
                buff.remaining -= this.dt;
                if (buff.remaining <= 0) {
                    delete entity.MobaBuffState.buffs[buffId];
                }
            }
        }
    }
}

class MobaMoveInputSystem extends ECS.ComblockSystem {
    filter(): ECS.IMatcher {
        return ECS.allOf(MobaMoveInputRequestComponent);
    }

    update(entities: ECS.Entity[]): void {
        const units = ECS.query<MobaUnitEntity>(ECS.allOf(MobaIdentityComponent, MobaPositionComponent).excludeOf(MobaDeadComponent));
        for (const inputEntity of entities) {
            const input = inputEntity.get(MobaMoveInputRequestComponent);
            const unit = units.find(candidate => candidate.MobaIdentity.id === input.unitId);
            if (!unit) {
                continue;
            }
            unit.MobaPosition.x += input.dx;
            unit.MobaPosition.y += input.dy;
        }
    }
}

function resetMobaEcs(): void {
    ECS.clear();
}

function createUnit(id: string, teamId: number, x: number, y: number, healthValue: number): MobaUnitEntity {
    const entity = ECS.createEntity<MobaUnitEntity>();
    entity.add(MobaIdentityComponent).id = id;
    const position = entity.add(MobaPositionComponent);
    position.x = x;
    position.y = y;
    entity.add(MobaTeamComponent).id = teamId;
    const health = entity.add(MobaHealthComponent);
    health.current = healthValue;
    health.max = healthValue;
    return entity;
}

function addVelocity(entity: MobaUnitEntity, x: number, y: number): void {
    const velocity = entity.add(MobaVelocityComponent);
    velocity.x = x;
    velocity.y = y;
}

function addAttack(entity: MobaUnitEntity, range: number, damage: number, cooldown: number): void {
    const attack = entity.add(MobaAttackComponent);
    attack.range = range;
    attack.damage = damage;
    attack.cooldown = cooldown;
}

function addRespawn(entity: MobaUnitEntity, remaining: number, spawnX: number, spawnY: number): void {
    const respawn = entity.add(MobaRespawnComponent);
    respawn.remaining = remaining;
    respawn.spawnX = spawnX;
    respawn.spawnY = spawnY;
}

function addManaAndCooldown(entity: MobaUnitEntity, mana: number): void {
    entity.add(MobaManaComponent).current = mana;
    entity.add(MobaSkillCooldownComponent);
}

function createDamageRequest(sourceEid: number, targetEid: number, amount: number): ECS.Entity {
    const entity = ECS.createEntity();
    const request = entity.add(MobaDamageRequestComponent);
    request.sourceEid = sourceEid;
    request.targetEid = targetEid;
    request.amount = amount;
    return entity;
}

function createCastRequest(
    casterEid: number,
    targetEid: number,
    options: { cost: number; range: number; damage: number; projectileSpeed: number; cooldown: number; skillId: string },
): ECS.Entity {
    const entity = ECS.createEntity();
    const request = entity.add(MobaCastRequestComponent);
    request.casterEid = casterEid;
    request.targetEid = targetEid;
    request.cost = options.cost;
    request.range = options.range;
    request.damage = options.damage;
    request.projectileSpeed = options.projectileSpeed;
    request.cooldown = options.cooldown;
    request.skillId = options.skillId;
    return entity;
}

function createBuffApplyRequest(
    targetEid: number,
    options: { buffId: string; stackDelta: number; maxStacks: number; remaining: number; priority: number; dispellable: boolean },
): ECS.Entity {
    const entity = ECS.createEntity();
    const request = entity.add(MobaBuffApplyRequestComponent);
    request.targetEid = targetEid;
    request.buffId = options.buffId;
    request.stackDelta = options.stackDelta;
    request.maxStacks = options.maxStacks;
    request.remaining = options.remaining;
    request.priority = options.priority;
    request.dispellable = options.dispellable;
    return entity;
}

function createDispelRequest(targetEid: number, maxPriority: number): ECS.Entity {
    const entity = ECS.createEntity();
    const request = entity.add(MobaDispelRequestComponent);
    request.targetEid = targetEid;
    request.maxPriority = maxPriority;
    return entity;
}

function createMoveInput(unitId: string, dx: number, dy: number): ECS.Entity {
    const entity = ECS.createEntity();
    const input = entity.add(MobaMoveInputRequestComponent);
    input.unitId = unitId;
    input.dx = dx;
    input.dy = dy;
    return entity;
}

function createProjectile(source: MobaUnitEntity, target: MobaUnitEntity, speed: number, damage: number): ECS.Entity {
    const entity = ECS.createEntity();
    const position = entity.add(MobaPositionComponent);
    position.x = source.MobaPosition.x;
    position.y = source.MobaPosition.y;
    const projectile = entity.add(MobaProjectileComponent);
    projectile.sourceEid = source.eid;
    projectile.targetEid = target.eid;
    projectile.speed = speed;
    projectile.damage = damage;
    return entity;
}

function findNearestEnemy(attacker: MobaUnitEntity, candidates: MobaUnitEntity[], range: number): MobaUnitEntity | null {
    let best: MobaUnitEntity | null = null;
    let bestDistanceSq = Infinity;
    for (const candidate of candidates) {
        if (candidate.eid === attacker.eid || candidate.MobaTeam.id === attacker.MobaTeam.id) {
            continue;
        }
        if (!isTargetable(candidate)) {
            continue;
        }
        const dx = candidate.MobaPosition.x - attacker.MobaPosition.x;
        const dy = candidate.MobaPosition.y - attacker.MobaPosition.y;
        const distanceSq = dx * dx + dy * dy;
        if (distanceSq <= range * range && distanceSq < bestDistanceSq) {
            best = candidate;
            bestDistanceSq = distanceSq;
        }
    }
    return best;
}

function isTargetable(candidate: MobaUnitEntity): boolean {
    if (candidate.has(MobaUntargetableComponent)) {
        return false;
    }
    if (candidate.has(MobaInvisibleComponent) && !candidate.has(MobaRevealedComponent)) {
        return false;
    }
    return true;
}

function canCast(caster: MobaUnitEntity | undefined, target: MobaUnitEntity | undefined, request: MobaCastRequestComponent): caster is MobaUnitEntity {
    if (!caster || !target || caster.has(MobaDeadComponent) || target.has(MobaDeadComponent)) {
        return false;
    }
    if (!caster.has(MobaManaComponent) || !caster.has(MobaSkillCooldownComponent) || !caster.has(MobaPositionComponent)) {
        return false;
    }
    if (!target.has(MobaPositionComponent) || caster.MobaMana.current < request.cost) {
        return false;
    }
    if ((caster.MobaSkillCooldown.remainingBySkill[request.skillId] || 0) > 0) {
        return false;
    }
    const dx = target.MobaPosition.x - caster.MobaPosition.x;
    const dy = target.MobaPosition.y - caster.MobaPosition.y;
    return dx * dx + dy * dy <= request.range * request.range;
}

function createCombatRoot(): ECS.RootSystem {
    return new ECS.RootSystem()
        .add(new MobaCooldownSystem())
        .add(new MobaStunTimerSystem())
        .add(new MobaMovementSystem())
        .add(new MobaSlowTimerSystem())
        .add(new MobaAttackSystem())
        .add(new MobaCastSkillSystem())
        .add(new MobaProjectileSystem())
        .add(new MobaDamageSystem())
        .add(new MobaDeathSystem())
        .add(new MobaRespawnSystem())
        .add(new ECS.DestroySystem(ECS.allOf(MobaDamageRequestComponent)))
        .add(new ECS.DestroySystem(ECS.allOf(MobaCastRequestComponent)));
}

function createBuffRoot(): ECS.RootSystem {
    return new ECS.RootSystem()
        .add(new MobaBuffApplySystem())
        .add(new MobaDispelSystem())
        .add(new MobaBuffTimerSystem())
        .add(new ECS.DestroySystem(ECS.allOf(MobaBuffApplyRequestComponent)))
        .add(new ECS.DestroySystem(ECS.allOf(MobaDispelRequestComponent)));
}

function createInputRoot(): ECS.RootSystem {
    return new ECS.RootSystem()
        .add(new MobaMoveInputSystem())
        .add(new ECS.DestroySystem(ECS.allOf(MobaMoveInputRequestComponent)));
}

function assertStatusAttackDeathAndRespawnPipeline(): void {
    resetMobaEcs();

    const runner = createUnit("runner", 1, 0, 0, 100);
    addVelocity(runner, 10, 0);
    runner.add(MobaStunComponent).remaining = 0.5;

    const attacker = createUnit("attacker", 1, 0, 0, 100);
    addAttack(attacker, 10, 15, 0.5);
    const enemy = createUnit("enemy", 2, 4, 0, 30);
    addRespawn(enemy, 0.5, 20, 0);

    const root = createCombatRoot();
    root.execute(0.25);
    assert.strictEqual(runner.MobaPosition.x, 0, "stunned units should not move while the stun is active");
    assert.strictEqual(enemy.MobaHealth.current, 15, "attacker should damage the nearest enemy once");

    root.execute(0.25);
    assert.strictEqual(runner.has(MobaStunComponent), false, "stun should expire through the timer system");
    assert.strictEqual(runner.MobaPosition.x, 2.5, "unit should move in the frame where stun has expired");
    assert.strictEqual(enemy.MobaHealth.current, 15, "attack cooldown should prevent an immediate second hit");

    root.execute(0.25);
    assert.strictEqual(enemy.MobaHealth.current, 0, "cooldown completion should allow the killing hit");
    assert.strictEqual(enemy.has(MobaDeadComponent), true, "dead units should receive the dead component");
    assert.strictEqual(
        ECS.query(ECS.allOf(MobaPositionComponent, MobaTeamComponent, MobaHealthComponent).excludeOf(MobaDeadComponent)).includes(enemy),
        false,
        "dead units should leave alive combat queries",
    );

    root.execute(0.5);
    assert.strictEqual(enemy.has(MobaDeadComponent), false, "respawn should remove dead state");
    assert.strictEqual(enemy.MobaHealth.current, 30, "respawn should restore health");
    assert.strictEqual(enemy.MobaPosition.x, 20, "respawn should move the unit to its spawn position");
}

function assertSlowAffectsMovementAndExpires(): void {
    resetMobaEcs();

    const unit = createUnit("slowTarget", 1, 0, 0, 100);
    addVelocity(unit, 10, 0);
    const slow = unit.add(MobaSlowComponent);
    slow.multiplier = 0.5;
    slow.remaining = 0.5;
    const root = createCombatRoot();

    root.execute(0.25);
    assert.strictEqual(unit.MobaPosition.x, 1.25, "slow should reduce movement while active");
    assert.strictEqual(unit.has(MobaSlowComponent), true, "slow should remain active before its duration expires");

    root.execute(0.25);
    assert.strictEqual(unit.MobaPosition.x, 2.5, "slow should still affect the frame in which it expires");
    assert.strictEqual(unit.has(MobaSlowComponent), false, "slow should be removed after its duration expires");

    root.execute(0.25);
    assert.strictEqual(unit.MobaPosition.x, 5, "movement should return to full speed after slow expires");
}

function assertTargetingIgnoresAlliesDeadAndOutOfRangeUnits(): void {
    resetMobaEcs();

    const attacker = createUnit("attacker", 1, 0, 0, 100);
    addAttack(attacker, 10, 10, 1);
    const ally = createUnit("ally", 1, 1, 0, 100);
    const deadEnemy = createUnit("deadEnemy", 2, 2, 0, 100);
    deadEnemy.add(MobaDeadComponent);
    const farEnemy = createUnit("farEnemy", 2, 20, 0, 100);
    const liveEnemy = createUnit("liveEnemy", 2, 5, 0, 100);

    createCombatRoot().execute(0);

    assert.strictEqual(ally.MobaHealth.current, 100, "auto targeting should ignore allies");
    assert.strictEqual(deadEnemy.MobaHealth.current, 100, "auto targeting should ignore dead enemies");
    assert.strictEqual(farEnemy.MobaHealth.current, 100, "auto targeting should ignore enemies outside range");
    assert.strictEqual(liveEnemy.MobaHealth.current, 90, "auto targeting should hit the nearest living enemy in range");
}

function assertAdvancedTargetFiltersHandleVisionUntargetableAndTeamChanges(): void {
    resetMobaEcs();

    const attacker = createUnit("attacker", 1, 0, 0, 100);
    addAttack(attacker, 10, 10, 0);
    const invisibleEnemy = createUnit("invisibleEnemy", 2, 2, 0, 100);
    invisibleEnemy.add(MobaInvisibleComponent);
    const untargetableEnemy = createUnit("untargetableEnemy", 2, 3, 0, 100);
    untargetableEnemy.add(MobaUntargetableComponent);
    const fallbackEnemy = createUnit("fallbackEnemy", 2, 5, 0, 100);
    const root = createCombatRoot();

    root.execute(0);
    assert.strictEqual(invisibleEnemy.MobaHealth.current, 100, "hidden invisible enemies should not be targeted");
    assert.strictEqual(untargetableEnemy.MobaHealth.current, 100, "untargetable enemies should not be targeted");
    assert.strictEqual(fallbackEnemy.MobaHealth.current, 90, "attacker should fall back to a visible targetable enemy");

    fallbackEnemy.add(MobaDeadComponent);
    invisibleEnemy.add(MobaRevealedComponent);
    root.execute(0);
    assert.strictEqual(invisibleEnemy.MobaHealth.current, 90, "revealed invisible enemies should become targetable");

    invisibleEnemy.MobaTeam.id = 1;
    root.execute(0);
    assert.strictEqual(invisibleEnemy.MobaHealth.current, 90, "team changes should immediately affect field-level target filtering");

    untargetableEnemy.remove(MobaUntargetableComponent);
    root.execute(0);
    assert.strictEqual(untargetableEnemy.MobaHealth.current, 90, "removing untargetable should allow the enemy to be selected");
}

function assertDamageResolutionUsesShieldLifestealReflectAndInvulnerability(): void {
    resetMobaEcs();

    const attacker = createUnit("attacker", 1, 0, 0, 100);
    attacker.MobaHealth.current = 50;
    attacker.add(MobaLifestealComponent).percent = 0.5;
    const target = createUnit("target", 2, 1, 0, 100);
    target.add(MobaShieldComponent).amount = 30;
    target.add(MobaReflectDamageComponent).amount = 10;
    const invulnerable = createUnit("invulnerable", 2, 2, 0, 100);
    invulnerable.add(MobaShieldComponent).amount = 10;
    invulnerable.add(MobaInvulnerableComponent);
    const root = new ECS.RootSystem()
        .add(new MobaDamageSystem())
        .add(new MobaDeathSystem())
        .add(new ECS.DestroySystem(ECS.allOf(MobaDamageRequestComponent)));

    createDamageRequest(attacker.eid, target.eid, 50);
    root.execute(0);
    assert.strictEqual(target.MobaShield.amount, 0, "shield should absorb damage before health");
    assert.strictEqual(target.MobaHealth.current, 80, "only damage beyond shield should reduce health");
    assert.strictEqual(attacker.MobaHealth.current, 50, "lifesteal and reflect should resolve in a deterministic order");

    createDamageRequest(attacker.eid, invulnerable.eid, 50);
    root.execute(0);
    assert.strictEqual(invulnerable.MobaHealth.current, 100, "invulnerable targets should not lose health");
    assert.strictEqual(invulnerable.MobaShield.amount, 10, "invulnerability should prevent shield consumption");
    assert.strictEqual(ECS.query(ECS.allOf(MobaDamageRequestComponent)).length, 0, "damage request cleanup should still run");
}

function assertBuffStackRefreshDispelAndExpiryRules(): void {
    resetMobaEcs();

    const target = createUnit("target", 1, 0, 0, 100);
    const root = createBuffRoot();

    createBuffApplyRequest(target.eid, { buffId: "poison", stackDelta: 1, maxStacks: 3, remaining: 5, priority: 1, dispellable: true });
    createBuffApplyRequest(target.eid, { buffId: "poison", stackDelta: 1, maxStacks: 3, remaining: 5, priority: 1, dispellable: true });
    createBuffApplyRequest(target.eid, { buffId: "fortify", stackDelta: 1, maxStacks: 1, remaining: 10, priority: 5, dispellable: false });
    root.execute(0);

    assert.strictEqual(target.MobaBuffState.buffs.poison.stacks, 2, "buff stacks should accumulate");
    assert.strictEqual(target.MobaBuffState.buffs.poison.remaining, 5, "same-duration refresh should keep remaining duration stable");
    assert.strictEqual(target.MobaBuffState.buffs.fortify.dispellable, false, "non-dispellable buffs should preserve their flag");

    createBuffApplyRequest(target.eid, { buffId: "poison", stackDelta: 2, maxStacks: 3, remaining: 8, priority: 1, dispellable: true });
    root.execute(0);
    assert.strictEqual(target.MobaBuffState.buffs.poison.stacks, 3, "buff stacks should cap at maxStacks");
    assert.strictEqual(target.MobaBuffState.buffs.poison.remaining, 8, "refresh should keep the longer remaining duration");

    createDispelRequest(target.eid, 1);
    root.execute(0);
    assert.strictEqual(target.MobaBuffState.buffs.poison, undefined, "dispel should remove matching dispellable buffs");
    assert.ok(target.MobaBuffState.buffs.fortify, "dispel should not remove non-dispellable buffs");

    root.execute(10);
    assert.deepStrictEqual(target.MobaBuffState.buffs, {}, "buff timer should remove expired buffs");
    assert.strictEqual(ECS.query(ECS.allOf(MobaBuffApplyRequestComponent)).length, 0, "buff apply commands should be cleaned");
    assert.strictEqual(ECS.query(ECS.allOf(MobaDispelRequestComponent)).length, 0, "dispel commands should be cleaned");
}

function assertSkillCommandProjectileCooldownAndCleanupPipeline(): void {
    resetMobaEcs();

    const caster = createUnit("caster", 1, 0, 0, 100);
    addManaAndCooldown(caster, 50);
    const target = createUnit("target", 2, 6, 0, 40);
    const skill = { cost: 20, range: 8, damage: 25, projectileSpeed: 10, cooldown: 1, skillId: "fireball" };
    const root = createCombatRoot();

    const firstRequest = createCastRequest(caster.eid, target.eid, skill);
    root.execute(0);
    assert.strictEqual(ECS.getEntityByEid(firstRequest.eid), undefined, "cast request should be destroyed after processing");
    assert.strictEqual(caster.MobaMana.current, 30, "valid cast should spend mana");
    assert.strictEqual(caster.MobaSkillCooldown.remainingBySkill.fireball, 1, "valid cast should start cooldown");
    assert.strictEqual(ECS.query(ECS.allOf(MobaProjectileComponent)).length, 1, "valid cast should create a projectile");

    root.execute(0.3);
    assert.strictEqual(target.MobaHealth.current, 40, "projectile should not deal damage before reaching the target");
    root.execute(0.3);
    assert.strictEqual(target.MobaHealth.current, 15, "projectile should deal damage on hit");
    assert.strictEqual(ECS.query(ECS.allOf(MobaProjectileComponent)).length, 0, "projectile should be destroyed after hit");
    assert.strictEqual(ECS.query(ECS.allOf(MobaDamageRequestComponent)).length, 0, "damage requests should be one-frame entities");

    const blockedByCooldown = createCastRequest(caster.eid, target.eid, skill);
    root.execute(0);
    assert.strictEqual(ECS.getEntityByEid(blockedByCooldown.eid), undefined, "invalid cast request should still be cleaned");
    assert.strictEqual(caster.MobaMana.current, 30, "cooldown-blocked cast should not spend mana");
    assert.strictEqual(ECS.query(ECS.allOf(MobaProjectileComponent)).length, 0, "cooldown-blocked cast should not create projectiles");

    root.execute(1);
    target.MobaPosition.x = 30;
    const outOfRange = createCastRequest(caster.eid, target.eid, skill);
    root.execute(0);
    assert.strictEqual(ECS.getEntityByEid(outOfRange.eid), undefined, "out-of-range cast request should be cleaned");
    assert.strictEqual(caster.MobaMana.current, 30, "out-of-range cast should not spend mana");
}

function assertProjectileCleansUpWhenTargetDiesBeforeImpact(): void {
    resetMobaEcs();

    const source = createUnit("source", 1, 0, 0, 100);
    const target = createUnit("target", 2, 10, 0, 100);
    const projectile = createProjectile(source, target, 1, 50);
    target.add(MobaDeadComponent);
    const root = new ECS.RootSystem()
        .add(new MobaProjectileSystem())
        .add(new MobaDamageSystem())
        .add(new ECS.DestroySystem(ECS.allOf(MobaDamageRequestComponent)));

    root.execute(0.5);
    assert.strictEqual(ECS.getEntityByEid(projectile.eid), undefined, "projectiles should be destroyed when their target is already dead");
    assert.strictEqual(target.MobaHealth.current, 100, "dead-target projectile cleanup should not apply damage");
    assert.strictEqual(ECS.query(ECS.allOf(MobaDamageRequestComponent)).length, 0, "dead-target projectile cleanup should not leave damage commands");
}

function runMoveInputSequence(initialX: number, inputs: number[]): number {
    resetMobaEcs();
    const unit = createUnit("hero", 1, initialX, 0, 100);
    const root = createInputRoot();
    for (const dx of inputs) {
        createMoveInput("hero", dx, 0);
        root.execute(0);
    }
    return unit.MobaPosition.x;
}

function assertAuthoritativeSnapshotReplaysPendingInputs(): void {
    const predicted = runMoveInputSequence(0, [1, 1, 1, 1, 1]);
    const authoritativeSnapshotX = 2.5;
    const pendingInputs = [1, 1];
    const reconciled = runMoveInputSequence(authoritativeSnapshotX, pendingInputs);
    const serverContinuation = runMoveInputSequence(authoritativeSnapshotX, pendingInputs);

    assert.strictEqual(predicted, 5, "client prediction should first apply all local inputs");
    assert.notStrictEqual(reconciled, predicted, "authoritative snapshot should be able to override predicted state");
    assert.strictEqual(reconciled, serverContinuation, "pending inputs should replay deterministically after snapshot import");
}

function loadNumericModule(): { NumericComponent: new () => any; NumericType: Record<string, number> } {
    const fs = require("fs");
    const path = require("path");
    const ts = require("typescript");
    const filePath = path.join(__dirname, "../../libs/ecs/numeric-component.ts");
    const source = fs.readFileSync(filePath, "utf8");
    const output = ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2020,
        },
    }).outputText;
    const module = { exports: {} };
    const localRequire = (request: string) => {
        if (request === "cc") {
            return { error: () => undefined, warn: () => undefined };
        }
        return require(request);
    };
    new Function("require", "module", "exports", output)(localRequire, module, module.exports);
    return module.exports as { NumericComponent: new () => any; NumericType: Record<string, number> };
}

function assertNumericComponentCalculatesMobaStatStacking(): void {
    const { NumericComponent, NumericType } = loadNumericModule();
    const attack = new NumericComponent();

    attack.setByKey(NumericType.Base, 100);
    attack.addByKey(NumericType.BaseAddValue, 20);
    attack.addByKey(NumericType.BaseAddPercent, 50);
    attack.addByKey(NumericType.FinalAddValue, 10);
    attack.addByKey(NumericType.FinalAddPercent, 20);

    assert.strictEqual(attack.getByKey(NumericType.Final), 228, "numeric stats should apply base add, base percent, final add and final percent in order");
    attack.reset();
    assert.strictEqual(attack.getByKey(NumericType.Final), 0, "numeric stats should reset cleanly between pooled uses");
}

function assertLargeMobaCommandChurnCleansTransientEntities(): void {
    resetMobaEcs();

    const units: MobaUnitEntity[] = [];
    for (let i = 0; i < 100; i++) {
        units.push(createUnit(`unit${i}`, i % 2, i, 0, 100));
    }
    for (let i = 0; i < 500; i++) {
        createDamageRequest(-1, units[i % units.length].eid, 1);
    }
    const root = new ECS.RootSystem()
        .add(new MobaDamageSystem())
        .add(new MobaDeathSystem())
        .add(new ECS.DestroySystem(ECS.allOf(MobaDamageRequestComponent)));

    root.execute(0);

    const totalHealth = units.reduce((sum, unit) => sum + unit.MobaHealth.current, 0);
    assert.strictEqual(totalHealth, 9500, "large damage-request churn should apply all command damage");
    assert.strictEqual(ECS.query(ECS.allOf(MobaDamageRequestComponent)).length, 0, "large damage-request churn should clean all transient commands");
    assert.strictEqual(ECS.query(ECS.allOf(MobaHealthComponent).excludeOf(MobaDeadComponent)).length, 100, "large churn should keep living-unit groups consistent");
}

function runDeterministicScriptedSimulation(): Array<{ id: string; x: number; hp: number; dead: boolean }> {
    resetMobaEcs();
    const attacker = createUnit("attacker", 1, 0, 0, 100);
    addAttack(attacker, 12, 12, 0.25);
    const enemy = createUnit("enemy", 2, 6, 0, 48);
    const root = createCombatRoot();
    for (let i = 0; i < 5; i++) {
        root.execute(0.25);
    }
    return ECS.query<MobaUnitEntity>(ECS.allOf(MobaIdentityComponent, MobaPositionComponent, MobaHealthComponent))
        .map(entity => ({
            id: entity.MobaIdentity.id,
            x: entity.MobaPosition.x,
            hp: entity.MobaHealth.current,
            dead: entity.has(MobaDeadComponent),
        }))
        .sort((a, b) => a.id.localeCompare(b.id));
}

function assertFixedTickSimulationIsReplayableByLogicalIdentity(): void {
    const first = runDeterministicScriptedSimulation();
    const second = runDeterministicScriptedSimulation();

    assert.deepStrictEqual(first, second, "fixed-tick combat should replay deterministically by logical identity");
}

const testCases: Array<[string, () => void]> = [
    ["moba status attack death and respawn pipeline", assertStatusAttackDeathAndRespawnPipeline],
    ["moba slow affects movement and expires", assertSlowAffectsMovementAndExpires],
    ["moba targeting ignores allies dead and out-of-range units", assertTargetingIgnoresAlliesDeadAndOutOfRangeUnits],
    ["moba advanced target filters handle vision untargetable and team changes", assertAdvancedTargetFiltersHandleVisionUntargetableAndTeamChanges],
    ["moba damage resolution uses shield lifesteal reflect and invulnerability", assertDamageResolutionUsesShieldLifestealReflectAndInvulnerability],
    ["moba buff stack refresh dispel and expiry rules", assertBuffStackRefreshDispelAndExpiryRules],
    ["moba skill command projectile cooldown and cleanup pipeline", assertSkillCommandProjectileCooldownAndCleanupPipeline],
    ["moba projectile cleans up when target dies before impact", assertProjectileCleansUpWhenTargetDiesBeforeImpact],
    ["moba authoritative snapshot replays pending inputs", assertAuthoritativeSnapshotReplaysPendingInputs],
    ["numeric component calculates moba stat stacking", assertNumericComponentCalculatesMobaStatStacking],
    ["large moba command churn cleans transient entities", assertLargeMobaCommandChurnCleansTransientEntities],
    ["moba fixed tick simulation is replayable by logical identity", assertFixedTickSimulationIsReplayableByLogicalIdentity],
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
    throw new Error(`ecs-moba-scenarios.test failed:\n${failures.join("\n")}`);
}

console.log("ecs-moba-scenarios.test passed");
