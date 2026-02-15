import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, Sky, useAnimations, useFBX } from '@react-three/drei';
import { AnimationClip, Box3, Group, LoopOnce, LoopRepeat, MathUtils, Mesh, Vector3 } from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { useGameStore } from '@/stores/gameStore';
import { CHARACTER_ASSETS, type CharacterId } from '@/config/characterAssets';
import { broadcast, onMessage } from '@/lib/multiplayer';
import { getCurrentUser } from '@/lib/profileAuth';

type EnemyConfig = {
    id: string;
    origin: [number, number, number];
    patrolRadius: number;
    speed: number;
    healthMultiplier?: number;
    damageMultiplier?: number;
    modelScale?: number;
    isBoss?: boolean;
};

type AbilityType = 'blue' | 'red' | 'purple';

type AbilityEffect = {
    id: string;
    type: AbilityType;
    origin: [number, number, number];
    direction: [number, number, number];
    duration: number;
    damage: number;
};

type GojoCastEffect = {
    id: string;
    type: AbilityType;
    origin: [number, number, number];
    duration: number;
};

type EnemyAbilityEffect = {
    id: string;
    casterId: string;
    mode: 'projectile' | 'drain';
    origin: [number, number, number];
    direction: [number, number, number];
    duration: number;
    damage: number;
    lifeStealRatio: number;
};

type ImpactEffect = {
    id: string;
    origin: [number, number, number];
    color: string;
    duration: number;
};

type PlayerSnapshot = {
    position: [number, number, number];
    rotationY: number;
};

type RemotePlayerSnapshot = PlayerSnapshot & {
    characterId: CharacterId;
    moving: boolean;
    isDead: boolean;
    lastSeen: number;
};

type EnemyRuntime = EnemyConfig & {
    health: number;
    maxHealth: number;
    isDead: boolean;
    respawnToken: number;
    healthMultiplier: number;
    damageMultiplier: number;
    modelScale: number;
    isBoss: boolean;
};

type BoxCollider = {
    center: [number, number];
    half: [number, number];
};

const createEnterableBuildingColliders = (
    centerX: number,
    centerZ: number,
    halfX: number = 4.8,
    halfZ: number = 4.8,
    thickness: number = 0.28
): BoxCollider[] => {
    return [
        { center: [centerX, centerZ - halfZ + thickness], half: [halfX, thickness] }, // back wall
        { center: [centerX - halfX + thickness, centerZ], half: [thickness, halfZ] }, // left wall
        { center: [centerX + halfX - thickness, centerZ], half: [thickness, halfZ] }, // right wall
        { center: [centerX, centerZ + halfZ - thickness], half: [halfX, thickness] }, // front wall (closed)
    ];
};

const ABILITY_COOLDOWN_MS: Record<AbilityType, number> = {
    blue: 3000,
    red: 4000,
    purple: 8000,
};

const ABILITY_DURATION_MS: Record<AbilityType, number> = {
    blue: 1100,
    red: 1100,
    purple: 1400,
};

const ABILITY_DAMAGE: Record<AbilityType, number> = {
    blue: 20,
    red: 30,
    purple: 45,
};

const SUKUNA_ATTACK_DAMAGE = 10;
const SUKUNA_ABILITY_DAMAGE = 12;
const SUKUNA_ABILITY_DURATION_MS = 900;
const SUKUNA_DRAIN_DAMAGE = 8;
const SUKUNA_MELEE_LIFESTEAL = 0.35;
const SUKUNA_ABILITY_LIFESTEAL = 0.45;
const PLAYER_COLLIDER_RADIUS = 1.0;
const ENEMY_COLLIDER_RADIUS = 1.35;
const PROJECTILE_COLLIDER_RADIUS = 0.4;
const WORLD_UP = new Vector3(0, 1, 0);
const isCharacterId = (value: unknown): value is CharacterId =>
    typeof value === 'string' && value in CHARACTER_ASSETS;

const ARENA_COLLIDERS: BoxCollider[] = [
    ...createEnterableBuildingColliders(-12, -10),
    ...createEnterableBuildingColliders(14, -8),
    ...createEnterableBuildingColliders(-16, 14),
    ...createEnterableBuildingColliders(11, 13),
    ...createEnterableBuildingColliders(0, 18),
    { center: [-34, 8], half: [5.6, 5.6] },
    { center: [36, -4], half: [6, 6] },
    { center: [24, 28], half: [5, 5] },
    { center: [-28, -30], half: [5, 5] },
    { center: [0, -30], half: [8, 2.1] },
    { center: [0, 32], half: [8, 2.1] },
];

const CITY_COLLIDERS: BoxCollider[] = [
    { center: [-22, -18], half: [8, 8] },
    { center: [24, -16], half: [8, 8] },
    { center: [-26, 20], half: [8, 8] },
    { center: [20, 18], half: [8, 8] },
    { center: [0, 0], half: [8, 8] },
    { center: [-44, -10], half: [6.8, 6.8] },
    { center: [44, 12], half: [6.8, 6.8] },
    { center: [0, 36], half: [7, 7] },
];

const DESERT_COLLIDERS: BoxCollider[] = [
    { center: [-20, -12], half: [3.8, 3.8] },
    { center: [15, -18], half: [3.8, 3.8] },
    { center: [-8, 15], half: [3.8, 3.8] },
    { center: [18, 12], half: [3.8, 3.8] },
    { center: [0, 0], half: [3.8, 3.8] },
    { center: [-36, 26], half: [4.8, 4.8] },
    { center: [40, -24], half: [4.8, 4.8] },
    { center: [26, 34], half: [4.8, 4.8] },
];

const MAP_BOUNDS: Record<string, number> = {
    arena: 112,
    city: 128,
    desert: 138,
};

const SPAWN_POINTS: Record<string, [number, number, number][]> = {
    arena: [
        [-62, 0, -54], [62, 0, -52], [-56, 0, 56], [58, 0, 58], [0, 0, -70], [0, 0, 72],
    ],
    city: [
        [-82, 0, -60], [82, 0, -58], [-70, 0, 68], [72, 0, 72], [0, 0, -86], [0, 0, 88],
    ],
    desert: [
        [-94, 0, -72], [94, 0, -70], [-78, 0, 78], [80, 0, 82], [0, 0, -102], [0, 0, 104],
    ],
};

const isBlockedByCollider = (
    x: number,
    z: number,
    colliders: BoxCollider[],
    radius: number = PLAYER_COLLIDER_RADIUS
) => {
    return colliders.some((collider) => {
        const dx = Math.abs(x - collider.center[0]);
        const dz = Math.abs(z - collider.center[1]);
        return dx < collider.half[0] + radius && dz < collider.half[1] + radius;
    });
};

const isOutsideMapBounds = (x: number, z: number, mapLimit: number) =>
    Math.abs(x) > mapLimit || Math.abs(z) > mapLimit;

const ThirdPersonPlayer = ({
    onSnapshot,
    colliders,
    mapLimit,
    isDead,
    onDeathAnimationEnd,
    characterId,
    itadoriTuning,
    touchMoveInput,
}: {
    onSnapshot?: (snapshot: PlayerSnapshot) => void;
    colliders: BoxCollider[];
    mapLimit: number;
    isDead: boolean;
    onDeathAnimationEnd?: () => void;
    characterId: CharacterId;
    itadoriTuning?: boolean;
    touchMoveInput?: React.MutableRefObject<{ x: number; z: number }> | null;
}) => {
    const playerAssets = CHARACTER_ASSETS[characterId];
    const isItadori = Boolean(itadoriTuning);
    const PLAYER_MODEL_SCALE = playerAssets.gameScale;
    const playerModelOffset = playerAssets.gameModelOffset ?? [0, 0, 0];
    const playerCameraOffset = playerAssets.gameCameraOffset ?? [0, 0, 0];
    const walkingFbx = useFBX(playerAssets.walkAnimPath);
    const idleFbx = useFBX(playerAssets.idleAnimPath);
    const deathFbx = useFBX(playerAssets.deathAnimPath);
    const playerModel = useMemo(() => skeletonClone(walkingFbx), [walkingFbx]);
    const animations = useMemo(
        () =>
            (walkingFbx.animations ?? []).map((clip) => {
                const cleaned = AnimationClip.parse(AnimationClip.toJSON(clip));
                cleaned.tracks = cleaned.tracks.filter(
                    (track) => !/^(mixamorig)?hips\.position$/i.test(track.name)
                );
                cleaned.name = 'walk';
                return cleaned;
            }).concat(
                (idleFbx.animations ?? []).map((clip) => {
                    const cleaned = AnimationClip.parse(AnimationClip.toJSON(clip));
                    cleaned.tracks = cleaned.tracks.filter(
                        (track) => !/^(mixamorig)?hips\.position$/i.test(track.name)
                    );
                    cleaned.name = 'idle';
                    return cleaned;
                })
            ).concat(
                (deathFbx.animations ?? []).map((clip) => {
                    const cleaned = AnimationClip.parse(AnimationClip.toJSON(clip));
                    cleaned.tracks = cleaned.tracks.filter(
                        (track) => !/^(mixamorig)?hips\.position$/i.test(track.name)
                    );
                    cleaned.name = 'death';
                    return cleaned;
                })
            ),
        [walkingFbx, idleFbx, deathFbx]
    );
    const [playerYOffset, setPlayerYOffset] = useState(0);
    const [playerCenterXZ, setPlayerCenterXZ] = useState<[number, number]>([0, 0]);
    const [playerEyeHeight, setPlayerEyeHeight] = useState(1.6);
    const playerRef = useRef<Group>(null);
    const modelRef = useRef<Group>(null);
    const keysRef = useRef({ w: false, a: false, s: false, d: false });
    const desiredCameraPosition = useRef(new Vector3());
    const lookAtPosition = useRef(new Vector3());
    const forwardRef = useRef(new Vector3());
    const rightRef = useRef(new Vector3());
    const moveRef = useRef(new Vector3());
    const rotatedCameraOffsetRef = useRef(new Vector3());
    const cameraYawRef = useRef(0);
    const cameraPitchRef = useRef(0.18);
    const isMovingRef = useRef(false);
    const deathPlayedRef = useRef(false);
    const deathFinishedRef = useRef(false);
    const { actions } = useAnimations(animations, playerModel);
    const walkAction = actions.walk;
    const idleAction = actions.idle;
    const deathAction = actions.death;

    useEffect(() => {
        const bbox = new Box3().setFromObject(playerModel);
        setPlayerYOffset(-bbox.min.y * PLAYER_MODEL_SCALE);
        if (isItadori) {
            const centerX = ((bbox.min.x + bbox.max.x) * 0.5) * PLAYER_MODEL_SCALE;
            const centerZ = ((bbox.min.z + bbox.max.z) * 0.5) * PLAYER_MODEL_SCALE;
            setPlayerCenterXZ([-centerX, -centerZ]);
            const modelHeight = (bbox.max.y - bbox.min.y) * PLAYER_MODEL_SCALE;
            setPlayerEyeHeight(MathUtils.clamp(modelHeight * 0.82, 1.35, 2.1));
        } else {
            setPlayerCenterXZ([0, 0]);
            setPlayerEyeHeight(1.6);
        }

        playerModel.traverse((obj) => {
            const mesh = obj as Mesh;
            if (!mesh.isMesh) return;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
        });

        playerModel.traverse((obj) => {
            const mesh = obj as Mesh;
            if (!mesh.isMesh) return;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((mat) => {
                const anyMat = mat as { skinning?: boolean; needsUpdate?: boolean };
                anyMat.skinning = true;
                anyMat.needsUpdate = true;
            });
        });
    }, [playerModel, isItadori, PLAYER_MODEL_SCALE]);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const key = e.key.toLowerCase();
            if (key === 'w' || key === 'a' || key === 's' || key === 'd') {
                keysRef.current[key as 'w' | 'a' | 's' | 'd'] = true;
            }
        };

        const onKeyUp = (e: KeyboardEvent) => {
            const key = e.key.toLowerCase();
            if (key === 'w' || key === 'a' || key === 's' || key === 'd') {
                keysRef.current[key as 'w' | 'a' | 's' | 'd'] = false;
            }
        };

        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
        };
    }, []);

    useEffect(() => {
        const onMouseMove = (e: MouseEvent) => {
            if (!document.pointerLockElement) return;
            const sensitivity = 0.0025;
            cameraYawRef.current -= e.movementX * sensitivity;
            cameraPitchRef.current -= e.movementY * sensitivity;
            cameraPitchRef.current = MathUtils.clamp(cameraPitchRef.current, 0.05, 0.5);
        };

        window.addEventListener('mousemove', onMouseMove);
        return () => window.removeEventListener('mousemove', onMouseMove);
    }, []);

    useEffect(() => {
        if (walkAction) {
            walkAction.enabled = true;
            walkAction.setLoop(LoopRepeat, Infinity);
            walkAction.clampWhenFinished = false;
            walkAction.setEffectiveWeight(1);
            walkAction.setEffectiveTimeScale(1);
            walkAction.play();
            walkAction.fadeOut(0);
        }
        if (idleAction) {
            idleAction.enabled = true;
            idleAction.setLoop(LoopRepeat, Infinity);
            idleAction.clampWhenFinished = false;
            idleAction.setEffectiveWeight(1);
            idleAction.setEffectiveTimeScale(1);
            idleAction.play();
            idleAction.fadeIn(0);
        }

        return () => {
            walkAction?.stop();
            idleAction?.stop();
            deathAction?.stop();
        };
    }, [walkAction, idleAction, deathAction]);

    useEffect(() => {
        if (!deathAction) return;
        deathAction.enabled = true;
        deathAction.setLoop(LoopOnce, 1);
        deathAction.clampWhenFinished = true;

        const mixer = deathAction.getMixer();
        const onFinished = (ev: any) => {
            if (ev.action !== deathAction || deathFinishedRef.current) return;
            deathFinishedRef.current = true;
            onDeathAnimationEnd?.();
        };
        mixer.addEventListener('finished', onFinished);

        return () => {
            mixer.removeEventListener('finished', onFinished);
        };
    }, [deathAction, onDeathAnimationEnd]);

    useEffect(() => {
        if (!deathAction || deathPlayedRef.current || !isDead) return;
        deathPlayedRef.current = true;
        walkAction?.fadeOut(0.12);
        idleAction?.fadeOut(0.12);
        deathAction.reset().fadeIn(0.1).play();
    }, [isDead, deathAction, walkAction, idleAction]);

    useFrame(({ camera }, delta) => {
        const player = playerRef.current;
        if (!player) return;

        const move = moveRef.current.set(0, 0, 0);
        const forward = forwardRef.current;
        const right = rightRef.current;

        // Movement is camera-relative, but character faces actual move direction.
        forward.set(Math.sin(cameraYawRef.current), 0, Math.cos(cameraYawRef.current)).normalize();
        right.crossVectors(forward, new Vector3(0, 1, 0)).normalize();

        if (!isDead) {
            if (keysRef.current.w) move.add(forward);
            if (keysRef.current.s) move.sub(forward);
            if (keysRef.current.d) move.add(right);
            if (keysRef.current.a) move.sub(right);
            if (touchMoveInput?.current) {
                const tx = touchMoveInput.current.x;
                const tz = touchMoveInput.current.z;
                if (Math.abs(tx) > 0.01) move.addScaledVector(right, tx);
                if (Math.abs(tz) > 0.01) move.addScaledVector(forward, tz);
            }
        }

        if (move.lengthSq() > 0) {
            move.normalize();
            const desiredYaw = Math.atan2(move.x, move.z);
            player.rotation.y = MathUtils.lerp(player.rotation.y, desiredYaw, 0.25);
            const moveSpeed = 8;
            const nextX = player.position.x + move.x * moveSpeed * delta;
            const nextZ = player.position.z + move.z * moveSpeed * delta;

            let resolvedX = nextX;
            let resolvedZ = nextZ;

            if (isBlockedByCollider(nextX, player.position.z, colliders)) {
                resolvedX = player.position.x;
            }
            if (isBlockedByCollider(resolvedX, nextZ, colliders)) {
                resolvedZ = player.position.z;
            }

            player.position.x = resolvedX;
            player.position.z = resolvedZ;
        }
        const isMoving = move.lengthSq() > 0;

        if (!isDead && walkAction && idleAction) {
            if (isMoving && !isMovingRef.current) {
                idleAction.fadeOut(0.2);
                walkAction.reset().fadeIn(0.2).play();
                isMovingRef.current = true;
            } else if (!isMoving && isMovingRef.current) {
                walkAction.fadeOut(0.2);
                idleAction.reset().fadeIn(0.2).play();
                isMovingRef.current = false;
            }
        } else if (walkAction) {
            walkAction.paused = !isMoving;
            walkAction.setEffectiveTimeScale(isMoving ? 1 : 0);
        }

        player.position.x = MathUtils.clamp(player.position.x, -mapLimit, mapLimit);
        player.position.z = MathUtils.clamp(player.position.z, -mapLimit, mapLimit);

        const followDistance = 7.5;
        const followHeight = 3.0;
        const yaw = cameraYawRef.current;
        const pitch = cameraPitchRef.current;
        const cosPitch = Math.cos(pitch);
        const rotatedOffset = rotatedCameraOffsetRef.current
            .set(playerCameraOffset[0], 0, playerCameraOffset[2])
            .applyAxisAngle(WORLD_UP, yaw);
        const anchorX = player.position.x + rotatedOffset.x;
        const anchorY = player.position.y + playerCameraOffset[1];
        const anchorZ = player.position.z + rotatedOffset.z;
        desiredCameraPosition.current.set(
            anchorX - Math.sin(yaw) * followDistance * cosPitch,
            anchorY + followHeight + Math.sin(pitch) * followDistance,
            anchorZ - Math.cos(yaw) * followDistance * cosPitch
        );
        camera.position.copy(desiredCameraPosition.current);

        lookAtPosition.current.set(anchorX, anchorY + playerEyeHeight, anchorZ);
        camera.lookAt(lookAtPosition.current);

        onSnapshot?.({
            position: [player.position.x, player.position.y, player.position.z],
            rotationY: player.rotation.y,
        });
    });

    return (
        <group ref={playerRef} position={[0, 0, 0]}>
            <group
                ref={modelRef}
                position={[
                    playerCenterXZ[0] + playerModelOffset[0],
                    playerYOffset + playerModelOffset[1],
                    playerCenterXZ[1] + playerModelOffset[2],
                ]}
                rotation={[0, 0, 0]}
                scale={PLAYER_MODEL_SCALE}
            >
                <primitive object={playerModel} />
            </group>
        </group>
    );
};

const EnemyUnit = ({
    enemy,
    playerSnapshotRef,
    onAttackPlayer,
    onCastAbility,
    onPositionUpdate,
    colliders,
    mapLimit,
}: {
    enemy: EnemyRuntime;
    playerSnapshotRef: React.MutableRefObject<PlayerSnapshot>;
    onAttackPlayer: (enemyId: string, amount: number, lifeStealRatio?: number) => void;
    onCastAbility: (
        casterId: string,
        origin: [number, number, number],
        direction: [number, number, number],
        mode: 'projectile' | 'drain'
    ) => void;
    onPositionUpdate: (id: string, position: [number, number, number]) => void;
    colliders: BoxCollider[];
    mapLimit: number;
}) => {
    const ENEMY_MODEL_SCALE = 2;
    const enemyRef = useRef<Group>(null);
    const enemyWalkFbx = useFBX('/models/Walking%20(2).fbx');
    const enemyIdleFbx = useFBX('/models/Standing%20Idle%20(1).fbx');
    const enemyDeathFbx = useFBX('/models/Standing%20React%20Death%20Backward%20(1).fbx');
    const enemyModel = useMemo(() => skeletonClone(enemyWalkFbx), [enemyWalkFbx]);
    const enemyAnimations = useMemo(
        () =>
            (enemyWalkFbx.animations ?? []).map((clip) => {
                const cleaned = AnimationClip.parse(AnimationClip.toJSON(clip));
                cleaned.tracks = cleaned.tracks.filter(
                    (track) => !/^(mixamorig)?hips\.position$/i.test(track.name)
                );
                cleaned.name = 'walk';
                return cleaned;
            }).concat(
                (enemyIdleFbx.animations ?? []).map((clip) => {
                    const cleaned = AnimationClip.parse(AnimationClip.toJSON(clip));
                    cleaned.tracks = cleaned.tracks.filter(
                        (track) => !/^(mixamorig)?hips\.position$/i.test(track.name)
                    );
                    cleaned.name = 'idle';
                    return cleaned;
                })
            ).concat(
                (enemyDeathFbx.animations ?? []).map((clip) => {
                    const cleaned = AnimationClip.parse(AnimationClip.toJSON(clip));
                    cleaned.tracks = cleaned.tracks.filter(
                        (track) => !/^(mixamorig)?hips\.position$/i.test(track.name)
                    );
                    cleaned.name = 'death';
                    return cleaned;
                })
            ),
        [enemyWalkFbx, enemyIdleFbx, enemyDeathFbx]
    );
    const attackCooldownRef = useRef(0);
    const tempMoveRef = useRef(new Vector3());
    const playerPosRef = useRef(new Vector3());
    const patrolRef = useRef(new Vector3(enemy.origin[0], enemy.origin[1], enemy.origin[2]));
    const desiredPosRef = useRef(new Vector3(enemy.origin[0], enemy.origin[1], enemy.origin[2]));
    const prevPosRef = useRef(new Vector3(enemy.origin[0], enemy.origin[1], enemy.origin[2]));
    const abilityCooldownRef = useRef(0);
    const [enemyYOffset, setEnemyYOffset] = useState(0);
    const isMovingRef = useRef(false);
    const deathStartedRef = useRef(false);
    const deathAtRef = useRef(0);
    const { actions } = useAnimations(enemyAnimations, enemyModel);
    const walkAction = actions.walk;
    const idleAction = actions.idle;
    const deathAction = actions.death;

    useEffect(() => {
        const bbox = new Box3().setFromObject(enemyModel);
        setEnemyYOffset(-bbox.min.y * ENEMY_MODEL_SCALE);

        enemyModel.traverse((obj) => {
            const mesh = obj as Mesh;
            if (!mesh.isMesh) return;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((mat) => {
                const anyMat = mat as { skinning?: boolean; needsUpdate?: boolean };
                anyMat.skinning = true;
                anyMat.needsUpdate = true;
            });
        });
    }, [enemyModel]);

    useEffect(() => {
        if (walkAction) {
            walkAction.enabled = true;
            walkAction.setLoop(LoopRepeat, Infinity);
            walkAction.clampWhenFinished = false;
            walkAction.setEffectiveWeight(1);
            walkAction.play();
            walkAction.fadeOut(0);
        }
        if (idleAction) {
            idleAction.enabled = true;
            idleAction.setLoop(LoopRepeat, Infinity);
            idleAction.clampWhenFinished = false;
            idleAction.setEffectiveWeight(1);
            idleAction.play();
            idleAction.fadeIn(0);
        }
        if (deathAction) {
            deathAction.enabled = true;
            deathAction.setLoop(LoopOnce, 1);
            deathAction.clampWhenFinished = true;
            deathAction.setEffectiveWeight(1);
        }
        return () => {
            walkAction?.stop();
            idleAction?.stop();
            deathAction?.stop();
        };
    }, [walkAction, idleAction, deathAction]);

    useFrame(({ clock }, delta) => {
        const enemyObj = enemyRef.current;
        if (!enemyObj) return;

        if (enemy.isDead) {
            if (!deathStartedRef.current) {
                deathStartedRef.current = true;
                deathAtRef.current = Date.now();
                walkAction?.fadeOut(0.1);
                idleAction?.fadeOut(0.1);
                deathAction?.reset().fadeIn(0.1).play();
            }
            return;
        }

        const t = clock.getElapsedTime();
        const player = playerSnapshotRef.current;
        playerPosRef.current.set(player.position[0], player.position[1], player.position[2]);

        const toPlayer = tempMoveRef.current.subVectors(playerPosRef.current, enemyObj.position);
        const distanceToPlayer = toPlayer.length();
        const isChasing = distanceToPlayer < 18;

        if (isChasing && distanceToPlayer > 0.001) {
            toPlayer.normalize();
            const chaseSpeed = enemy.speed * 3.2;
            desiredPosRef.current.copy(enemyObj.position).addScaledVector(toPlayer, chaseSpeed * delta);
        } else {
            patrolRef.current.set(
                enemy.origin[0] + Math.cos(t * enemy.speed) * enemy.patrolRadius,
                enemy.origin[1],
                enemy.origin[2] + Math.sin(t * enemy.speed) * enemy.patrolRadius
            );
            desiredPosRef.current.lerp(patrolRef.current, 0.08);
        }

        const lerpedX = MathUtils.lerp(enemyObj.position.x, desiredPosRef.current.x, 0.35);
        const lerpedZ = MathUtils.lerp(enemyObj.position.z, desiredPosRef.current.z, 0.35);

        let resolvedX = lerpedX;
        let resolvedZ = lerpedZ;
        if (isBlockedByCollider(lerpedX, enemyObj.position.z, colliders, ENEMY_COLLIDER_RADIUS)) {
            resolvedX = enemyObj.position.x;
        }
        if (isBlockedByCollider(resolvedX, lerpedZ, colliders, ENEMY_COLLIDER_RADIUS)) {
            resolvedZ = enemyObj.position.z;
        }

        enemyObj.position.x = MathUtils.clamp(resolvedX, -mapLimit, mapLimit);
        enemyObj.position.z = MathUtils.clamp(resolvedZ, -mapLimit, mapLimit);

        const lookDir = tempMoveRef.current.subVectors(desiredPosRef.current, enemyObj.position);
        if (lookDir.lengthSq() > 0.0001) {
            const desiredYaw = Math.atan2(lookDir.x, lookDir.z);
            enemyObj.rotation.y = MathUtils.lerp(enemyObj.rotation.y, desiredYaw, 0.16);
        }

        const dx = enemyObj.position.x - prevPosRef.current.x;
        const dz = enemyObj.position.z - prevPosRef.current.z;
        const moveSpeedSq = dx * dx + dz * dz;
        const isMoving = moveSpeedSq > 0.00002;
        prevPosRef.current.set(enemyObj.position.x, enemyObj.position.y, enemyObj.position.z);
        if (walkAction && idleAction) {
            if (isMoving && !isMovingRef.current) {
                idleAction.fadeOut(0.16);
                walkAction.reset().fadeIn(0.16).play();
                isMovingRef.current = true;
            } else if (!isMoving && isMovingRef.current) {
                walkAction.fadeOut(0.16);
                idleAction.reset().fadeIn(0.16).play();
                isMovingRef.current = false;
            }
        }

        if (distanceToPlayer < 2.4 && t > attackCooldownRef.current) {
            attackCooldownRef.current = t + 0.95;
            onAttackPlayer(
                enemy.id,
                Math.ceil(SUKUNA_ATTACK_DAMAGE * enemy.damageMultiplier),
                Math.min(0.75, SUKUNA_MELEE_LIFESTEAL * enemy.damageMultiplier)
            );
        }

        if (distanceToPlayer >= 3.2 && distanceToPlayer < 16 && t > abilityCooldownRef.current) {
            abilityCooldownRef.current = t + 3.2;
            const dir = tempMoveRef.current.subVectors(playerPosRef.current, enemyObj.position).normalize();
            const abilityMode: 'projectile' | 'drain' =
                distanceToPlayer < 7.5 && Math.random() > 0.45 ? 'drain' : 'projectile';
            onCastAbility(
                enemy.id,
                [enemyObj.position.x, enemyObj.position.y + 1.2, enemyObj.position.z],
                [dir.x, 0, dir.z],
                abilityMode
            );
        }

        onPositionUpdate(enemy.id, [enemyObj.position.x, enemyObj.position.y, enemyObj.position.z]);
    });

    const hpRatio = Math.max(0, enemy.health / enemy.maxHealth);
    if (enemy.isDead && deathStartedRef.current && deathAtRef.current > 0) {
        // allow death animation to be visible briefly before despawn
        if (Date.now() - deathAtRef.current > 1400) return null;
    }

    return (
        <group ref={enemyRef} position={enemy.origin}>
            <group position={[0, enemyYOffset, 0]} scale={[ENEMY_MODEL_SCALE, ENEMY_MODEL_SCALE, ENEMY_MODEL_SCALE]}>
                <primitive object={enemyModel} />
            </group>
            <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                <circleGeometry args={[0.9, 20]} />
                <meshStandardMaterial color="#7f1d1d" transparent opacity={0.35} />
            </mesh>
            <group position={[0, 3.6, 0]}>
                <mesh position={[0, 0, 0]}>
                    <planeGeometry args={[1.8, 0.16]} />
                    <meshBasicMaterial color="#111827" transparent opacity={0.8} />
                </mesh>
                <mesh position={[-(1.8 - 1.8 * hpRatio) / 2, 0, 0.01]}>
                    <planeGeometry args={[1.8 * hpRatio, 0.12]} />
                    <meshBasicMaterial color={hpRatio > 0.5 ? "#22c55e" : hpRatio > 0.25 ? "#f59e0b" : "#ef4444"} />
                </mesh>
            </group>
        </group>
    );
};

useFBX.preload(CHARACTER_ASSETS.gojo.walkAnimPath);
useFBX.preload(CHARACTER_ASSETS.gojo.idleAnimPath);
useFBX.preload(CHARACTER_ASSETS.gojo.deathAnimPath);
useFBX.preload(CHARACTER_ASSETS.itadori.walkAnimPath);
useFBX.preload(CHARACTER_ASSETS.itadori.idleAnimPath);
useFBX.preload(CHARACTER_ASSETS.itadori.deathAnimPath);
useFBX.preload('/models/Walking%20(2).fbx');
useFBX.preload('/models/Standing%20Idle%20(1).fbx');
useFBX.preload('/models/Standing%20React%20Death%20Backward%20(1).fbx');

const AbilityProjectile = ({
    effect,
    colliders,
    mapLimit,
    onEnd,
    onWallImpact,
}: {
    effect: AbilityEffect;
    colliders: BoxCollider[];
    mapLimit: number;
    onEnd: (id: string) => void;
    onWallImpact: (position: [number, number, number], color: string) => void;
}) => {
    const ref = useRef<Group>(null);
    const startTimeRef = useRef<number | null>(null);
    const coreRef = useRef<Group>(null);
    const ringRef = useRef<Group>(null);
    const endedRef = useRef(false);

    useFrame(({ clock }) => {
        if (!ref.current || endedRef.current) return;
        if (startTimeRef.current === null) {
            startTimeRef.current = clock.getElapsedTime();
        }

        const elapsed = clock.getElapsedTime() - startTimeRef.current;
        const t = Math.min(elapsed / (effect.duration / 1000), 1);
        const speed = effect.type === 'purple' ? 32 : 24;
        const distance = speed * elapsed;

        const nextX = effect.origin[0] + effect.direction[0] * distance;
        const nextY = effect.origin[1];
        const nextZ = effect.origin[2] + effect.direction[2] * distance;
        ref.current.position.set(nextX, nextY, nextZ);
        ref.current.scale.setScalar(effect.type === 'purple' ? 1 + t * 0.5 : 1 + t * 0.25);
        if (coreRef.current) {
            coreRef.current.rotation.y += 0.18;
            coreRef.current.rotation.x += 0.1;
        }
        if (ringRef.current) {
            const ringScale = 0.8 + t * 2.2;
            ringRef.current.scale.setScalar(ringScale);
        }

        const color = effect.type === 'blue' ? '#3b82f6' : effect.type === 'red' ? '#ef4444' : '#a855f7';
        const hitWall =
            isBlockedByCollider(nextX, nextZ, colliders, PROJECTILE_COLLIDER_RADIUS) ||
            isOutsideMapBounds(nextX, nextZ, mapLimit);
        if (hitWall) {
            endedRef.current = true;
            onWallImpact([nextX, nextY, nextZ], color);
            onEnd(effect.id);
            return;
        }

        if (elapsed >= effect.duration / 1000) {
            endedRef.current = true;
            onEnd(effect.id);
        }
    });

    const color = effect.type === 'blue' ? '#3b82f6' : effect.type === 'red' ? '#ef4444' : '#a855f7';
    const radius = effect.type === 'purple' ? 0.85 : 0.55;

    return (
        <group ref={ref} position={effect.origin}>
            <pointLight color={color} intensity={2.2} distance={10} />
            <group ref={coreRef}>
                <mesh>
                    <sphereGeometry args={[radius, 28, 28]} />
                    <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.1} />
                </mesh>
            </group>
            <group ref={ringRef}>
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[radius * 1.1, radius * 0.1, 12, 30]} />
                    <meshBasicMaterial color={color} transparent opacity={0.55} />
                </mesh>
            </group>
        </group>
    );
};

const GojoCastAura = ({ effect }: { effect: GojoCastEffect }) => {
    const ref = useRef<Group>(null);
    const ringRef = useRef<Group>(null);
    const startTimeRef = useRef<number | null>(null);

    useFrame(({ clock }) => {
        if (!ref.current) return;
        if (startTimeRef.current === null) startTimeRef.current = clock.getElapsedTime();

        const elapsed = clock.getElapsedTime() - startTimeRef.current;
        const t = Math.min(elapsed / (effect.duration / 1000), 1);
        const fade = 1 - t;

        ref.current.position.set(effect.origin[0], effect.origin[1] + 1.2, effect.origin[2]);
        ref.current.scale.setScalar(0.8 + t * 1.6);
        if (ringRef.current) {
            ringRef.current.rotation.y += 0.16;
            ringRef.current.scale.setScalar(0.9 + t * 2.4);
        }

        ref.current.traverse((obj: any) => {
            if (obj.material && 'opacity' in obj.material) {
                obj.material.opacity = Math.max(0, fade * 0.8);
            }
        });
    });

    const color = effect.type === 'blue' ? '#3b82f6' : effect.type === 'red' ? '#ef4444' : '#a855f7';

    return (
        <group ref={ref} position={effect.origin}>
            <pointLight color={color} intensity={1.6} distance={8} />
            <mesh>
                <sphereGeometry args={[0.65, 22, 22]} />
                <meshBasicMaterial color={color} transparent opacity={0.8} />
            </mesh>
            <group ref={ringRef}>
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[1.1, 0.08, 12, 36]} />
                    <meshBasicMaterial color={color} transparent opacity={0.75} />
                </mesh>
            </group>
        </group>
    );
};

const EnemyAbilityProjectile = ({
    effect,
    playerSnapshotRef,
    onHitPlayer,
    onHitImpact,
    colliders,
    mapLimit,
    onEnd,
    onWallImpact,
}: {
    effect: EnemyAbilityEffect;
    playerSnapshotRef: React.MutableRefObject<PlayerSnapshot>;
    onHitPlayer: (enemyId: string, amount: number, lifeStealRatio?: number) => void;
    onHitImpact: (position: [number, number, number], color: string) => void;
    colliders: BoxCollider[];
    mapLimit: number;
    onEnd: (id: string) => void;
    onWallImpact: (position: [number, number, number], color: string) => void;
}) => {
    const ref = useRef<Group>(null);
    const startTimeRef = useRef<number | null>(null);
    const hitRef = useRef(false);
    const endedRef = useRef(false);
    const drainTickAtRef = useRef(0);
    const drainHitsRef = useRef(0);

    useFrame(({ clock }) => {
        if (!ref.current || endedRef.current) return;
        if (startTimeRef.current === null) startTimeRef.current = clock.getElapsedTime();

        const elapsed = clock.getElapsedTime() - startTimeRef.current;

        if (effect.mode === 'drain') {
            const t = Math.min(elapsed / (effect.duration / 1000), 1);
            ref.current.position.set(effect.origin[0], effect.origin[1], effect.origin[2]);
            const radius = 1.2 + t * 4.3;
            ref.current.scale.setScalar(0.9 + t * 1.8);
            ref.current.rotation.y += 0.08;

            if (elapsed >= drainTickAtRef.current && drainHitsRef.current < 3) {
                drainTickAtRef.current = elapsed + 0.24;
                const p = playerSnapshotRef.current.position;
                const dx = effect.origin[0] - p[0];
                const dz = effect.origin[2] - p[2];
                const dist = Math.sqrt(dx * dx + dz * dz);
                if (dist <= radius + 0.6) {
                    drainHitsRef.current += 1;
                    onHitPlayer(effect.casterId, effect.damage, effect.lifeStealRatio);
                    onHitImpact([p[0], p[1] + 1.35, p[2]], '#f43f5e');
                }
            }

            if (elapsed >= effect.duration / 1000) {
                endedRef.current = true;
                onEnd(effect.id);
            }
            return;
        }

        const speed = 18;
        const distance = speed * elapsed;
        const nextX = effect.origin[0] + effect.direction[0] * distance;
        const nextY = effect.origin[1];
        const nextZ = effect.origin[2] + effect.direction[2] * distance;
        ref.current.position.set(nextX, nextY, nextZ);
        ref.current.rotation.y += 0.22;

        const hitWall =
            isBlockedByCollider(nextX, nextZ, colliders, PROJECTILE_COLLIDER_RADIUS) ||
            isOutsideMapBounds(nextX, nextZ, mapLimit);
        if (hitWall) {
            hitRef.current = true;
            endedRef.current = true;
            onWallImpact([nextX, nextY, nextZ], '#f97316');
            onEnd(effect.id);
            return;
        }

        if (!hitRef.current) {
            const p = playerSnapshotRef.current.position;
            const dx = nextX - p[0];
            const dz = nextZ - p[2];
            const distSq = dx * dx + dz * dz;
            if (distSq < 2.2 * 2.2) {
                hitRef.current = true;
                endedRef.current = true;
                onHitPlayer(effect.casterId, effect.damage, effect.lifeStealRatio);
                onHitImpact([p[0], p[1] + 1.4, p[2]], '#f97316');
                onEnd(effect.id);
            }
        }

        if (elapsed >= effect.duration / 1000 && !hitRef.current) {
            endedRef.current = true;
            onEnd(effect.id);
        }
    });

    return (
        <group ref={ref} position={effect.origin}>
            {effect.mode === 'drain' ? (
                <>
                    <pointLight color="#f43f5e" intensity={1.6} distance={10} />
                    <mesh rotation={[Math.PI / 2, 0, 0]}>
                        <torusGeometry args={[1.15, 0.16, 14, 34]} />
                        <meshStandardMaterial color="#f43f5e" emissive="#fb7185" emissiveIntensity={0.85} />
                    </mesh>
                    <mesh>
                        <sphereGeometry args={[0.42, 16, 16]} />
                        <meshBasicMaterial color="#be123c" transparent opacity={0.65} />
                    </mesh>
                </>
            ) : (
                <>
                    <pointLight color="#f97316" intensity={1.4} distance={8} />
                    <mesh>
                        <octahedronGeometry args={[0.55, 0]} />
                        <meshStandardMaterial color="#f97316" emissive="#fb923c" emissiveIntensity={0.85} />
                    </mesh>
                </>
            )}
        </group>
    );
};

const WallImpactEffect = ({ effect }: { effect: ImpactEffect }) => {
    const ref = useRef<Group>(null);
    const startTimeRef = useRef<number | null>(null);
    const directions = useMemo(
        () =>
            Array.from({ length: 9 }).map(() => {
                const a = Math.random() * Math.PI * 2;
                const y = 0.15 + Math.random() * 0.55;
                return [Math.cos(a), y, Math.sin(a)] as [number, number, number];
            }),
        []
    );

    useFrame(({ clock }) => {
        if (!ref.current) return;
        if (startTimeRef.current === null) startTimeRef.current = clock.getElapsedTime();
        const elapsed = clock.getElapsedTime() - startTimeRef.current;
        const t = Math.min(elapsed / (effect.duration / 1000), 1);
        ref.current.scale.setScalar(0.8 + t * 1.2);
        ref.current.traverse((obj: any) => {
            if (obj.material && 'opacity' in obj.material) {
                obj.material.opacity = Math.max(0, 0.9 - t);
            }
        });
    });

    return (
        <group ref={ref} position={effect.origin}>
            {directions.map((d, idx) => (
                <mesh
                    key={idx}
                    position={[d[0] * 0.55, d[1] * 0.55, d[2] * 0.55]}
                    rotation={[d[1], d[0], d[2]]}
                >
                    <tetrahedronGeometry args={[0.11, 0]} />
                    <meshBasicMaterial color={effect.color} transparent opacity={0.85} />
                </mesh>
            ))}
            <mesh rotation={[Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.22, 0.8, 28]} />
                <meshBasicMaterial color={effect.color} transparent opacity={0.6} />
            </mesh>
        </group>
    );
};

const GrassPatch = ({
    position,
    scale = 1,
    hue = '#4f7f3f',
}: {
    position: [number, number, number];
    scale?: number;
    hue?: string;
}) => {
    const blades = [
        [0, 0.2, 0, 0.23],
        [0.35, 0.18, 0.25, 0.18],
        [-0.28, 0.16, 0.3, 0.2],
        [0.22, 0.16, -0.26, 0.17],
        [-0.3, 0.15, -0.24, 0.16],
        [0.05, 0.14, 0.38, 0.16],
    ] as const;

    return (
        <group position={position} scale={scale}>
            {blades.map(([x, y, z, s], i) => (
                <mesh key={i} position={[x, y, z]} castShadow receiveShadow>
                    <coneGeometry args={[s, 0.55 + i * 0.02, 5]} />
                    <meshStandardMaterial color={hue} roughness={0.94} />
                </mesh>
            ))}
        </group>
    );
};

const RemotePlayerAvatar = ({
    snapshot,
    name,
}: {
    snapshot: RemotePlayerSnapshot;
    name: string;
}) => {
    const playerAssets = CHARACTER_ASSETS[snapshot.characterId];
    const walkFbx = useFBX(playerAssets.walkAnimPath);
    const idleFbx = useFBX(playerAssets.idleAnimPath);
    const deathFbx = useFBX(playerAssets.deathAnimPath);
    const model = useMemo(() => skeletonClone(walkFbx), [walkFbx]);
    const animations = useMemo(
        () =>
            (walkFbx.animations ?? []).map((clip) => {
                const cleaned = AnimationClip.parse(AnimationClip.toJSON(clip));
                cleaned.tracks = cleaned.tracks.filter(
                    (track) => !/^(mixamorig)?hips\.position$/i.test(track.name)
                );
                cleaned.name = 'walk';
                return cleaned;
            }).concat(
                (idleFbx.animations ?? []).map((clip) => {
                    const cleaned = AnimationClip.parse(AnimationClip.toJSON(clip));
                    cleaned.tracks = cleaned.tracks.filter(
                        (track) => !/^(mixamorig)?hips\.position$/i.test(track.name)
                    );
                    cleaned.name = 'idle';
                    return cleaned;
                })
            ).concat(
                (deathFbx.animations ?? []).map((clip) => {
                    const cleaned = AnimationClip.parse(AnimationClip.toJSON(clip));
                    cleaned.tracks = cleaned.tracks.filter(
                        (track) => !/^(mixamorig)?hips\.position$/i.test(track.name)
                    );
                    cleaned.name = 'death';
                    return cleaned;
                })
            ),
        [walkFbx, idleFbx, deathFbx]
    );
    const [modelYOffset, setModelYOffset] = useState(0);
    const [modelHeight, setModelHeight] = useState(2.3);
    const [modelCenterXZ, setModelCenterXZ] = useState<[number, number]>([0, 0]);
    const deathPlayedRef = useRef(false);
    const { actions } = useAnimations(animations, model);
    const walkAction = actions.walk;
    const idleAction = actions.idle;
    const deathAction = actions.death;

    useEffect(() => {
        const bbox = new Box3().setFromObject(model);
        const height = (bbox.max.y - bbox.min.y) * playerAssets.gameScale;
        setModelHeight(height);
        setModelYOffset(-bbox.min.y * playerAssets.gameScale);
        const centerX = ((bbox.min.x + bbox.max.x) * 0.5) * playerAssets.gameScale;
        const centerZ = ((bbox.min.z + bbox.max.z) * 0.5) * playerAssets.gameScale;
        setModelCenterXZ([-centerX, -centerZ]);

        model.traverse((obj) => {
            const mesh = obj as Mesh;
            if (!mesh.isMesh) return;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
        });
    }, [model, playerAssets.gameScale]);

    useEffect(() => {
        if (snapshot.isDead) {
            if (!deathAction || deathPlayedRef.current) return;
            deathPlayedRef.current = true;
            walkAction?.stop();
            idleAction?.stop();
            deathAction.reset();
            deathAction.loop = LoopOnce;
            deathAction.clampWhenFinished = true;
            deathAction.play();
            return;
        }

        deathPlayedRef.current = false;
        deathAction?.stop();

        if (snapshot.moving) {
            idleAction?.fadeOut(0.15);
            if (walkAction) {
                walkAction.reset();
                walkAction.loop = LoopRepeat;
                walkAction.fadeIn(0.2).play();
            }
            return;
        }

        walkAction?.fadeOut(0.15);
        if (idleAction) {
            idleAction.reset();
            idleAction.loop = LoopRepeat;
            idleAction.fadeIn(0.2).play();
        }
    }, [snapshot.isDead, snapshot.moving, walkAction, idleAction, deathAction]);

    const [offX, offY, offZ] = playerAssets.gameModelOffset ?? [0, 0, 0];

    return (
        <group position={snapshot.position} rotation={[0, snapshot.rotationY, 0]}>
            <primitive
                object={model}
                scale={playerAssets.gameScale}
                position={[offX + modelCenterXZ[0], offY + modelYOffset, offZ + modelCenterXZ[1]]}
            />
            <Html
                position={[offX + modelCenterXZ[0], offY + modelHeight + 3.35, offZ + modelCenterXZ[1]]}
                center
                distanceFactor={14}
                transform
            >
                <div className="rounded bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-cyan-200 border border-cyan-300/35 whitespace-nowrap text-center">
                    {name}
                </div>
            </Html>
        </group>
    );
};

const DetailedTree = ({
    position,
    scale = 1,
    trunkColor = '#5a3e24',
    leafColor = '#2f7a39',
}: {
    position: [number, number, number];
    scale?: number;
    trunkColor?: string;
    leafColor?: string;
}) => (
    <group position={position} scale={scale}>
        <mesh position={[0, 1.6, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.22, 0.32, 3.2, 10]} />
            <meshStandardMaterial color={trunkColor} roughness={0.96} />
        </mesh>
        <mesh position={[0, 3.9, 0]} castShadow receiveShadow>
            <sphereGeometry args={[1.05, 16, 16]} />
            <meshStandardMaterial color={leafColor} roughness={0.88} />
        </mesh>
        <mesh position={[0.9, 3.55, 0.2]} castShadow receiveShadow>
            <sphereGeometry args={[0.74, 14, 14]} />
            <meshStandardMaterial color={leafColor} roughness={0.88} />
        </mesh>
        <mesh position={[-0.78, 3.45, 0.1]} castShadow receiveShadow>
            <sphereGeometry args={[0.67, 14, 14]} />
            <meshStandardMaterial color={leafColor} roughness={0.88} />
        </mesh>
        <mesh position={[0.15, 3.15, -0.82]} castShadow receiveShadow>
            <sphereGeometry args={[0.62, 14, 14]} />
            <meshStandardMaterial color={leafColor} roughness={0.88} />
        </mesh>
        {[[-0.7, 0.04, -0.2], [0.52, 0.04, 0.1], [0.12, 0.04, -0.55], [-0.2, 0.04, 0.6]].map((p, i) => (
            <mesh key={i} position={p as [number, number, number]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                <circleGeometry args={[0.14, 8]} />
                <meshStandardMaterial color="#7fbf57" roughness={1} />
            </mesh>
        ))}
    </group>
);

const EnterableBuilding = ({
    position,
    size = [9.6, 8.6, 9.6],
    color = '#1f2937',
}: {
    position: [number, number, number];
    size?: [number, number, number];
    color?: string;
}) => {
    const [w, h, d] = size;
    const wall = 0.28;
    const doorW = 2.3;

    return (
        <group position={position}>
            <mesh position={[0, 0.04, 0]} receiveShadow>
                <boxGeometry args={[w - 0.28, 0.08, d - 0.28]} />
                <meshStandardMaterial color="#111827" roughness={0.95} />
            </mesh>

            <mesh position={[0, h * 0.5, -d * 0.5 + wall * 0.5]} castShadow receiveShadow>
                <boxGeometry args={[w, h, wall]} />
                <meshStandardMaterial color={color} />
            </mesh>
            <mesh position={[-w * 0.5 + wall * 0.5, h * 0.5, 0]} castShadow receiveShadow>
                <boxGeometry args={[wall, h, d]} />
                <meshStandardMaterial color={color} />
            </mesh>
            <mesh position={[w * 0.5 - wall * 0.5, h * 0.5, 0]} castShadow receiveShadow>
                <boxGeometry args={[wall, h, d]} />
                <meshStandardMaterial color={color} />
            </mesh>
            <mesh position={[0, h * 0.5, d * 0.5 - wall * 0.5]} castShadow receiveShadow>
                <boxGeometry args={[w, h, wall]} />
                <meshStandardMaterial color={color} />
            </mesh>

            <mesh position={[-w * 0.5 + wall * 0.35, h * 0.62, 0]} rotation={[0, Math.PI / 2, 0]}>
                <planeGeometry args={[1.8, 1.1]} />
                <meshBasicMaterial color="#67e8f9" transparent opacity={0.22} />
            </mesh>
            <mesh position={[w * 0.5 - wall * 0.35, h * 0.62, 0]} rotation={[0, -Math.PI / 2, 0]}>
                <planeGeometry args={[1.8, 1.1]} />
                <meshBasicMaterial color="#67e8f9" transparent opacity={0.22} />
            </mesh>

            {[0, 1, 2, 3].map((i) => (
                <mesh
                    key={i}
                    position={[0, 0.12 + i * 0.16, d * 0.5 + 1.1 - i * 0.54]}
                    receiveShadow
                >
                    <boxGeometry args={[2.5, 0.16, 0.54]} />
                    <meshStandardMaterial color="#334155" />
                </mesh>
            ))}
            <mesh position={[0, h + 0.52, 0]} castShadow receiveShadow>
                <boxGeometry args={[w + 0.3, 1.04, d + 0.3]} />
                <meshStandardMaterial color="#0f172a" roughness={0.72} metalness={0.1} />
            </mesh>
            <mesh position={[0, h * 0.34, d * 0.5 + 0.03]} castShadow>
                <planeGeometry args={[doorW * 0.8, h * 0.64]} />
                <meshStandardMaterial color="#3f2b1e" roughness={0.8} metalness={0.05} />
            </mesh>
        </group>
    );
};

const ArenaMap = () => (
    <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[250, 250]} />
            <meshStandardMaterial color="#375b35" roughness={0.95} metalness={0} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
            <ringGeometry args={[26, 118, 92]} />
            <meshStandardMaterial color="#5d7a52" transparent opacity={0.3} />
        </mesh>
        {[[-58, 0.03, -60], [48, 0.03, -52], [-50, 0.03, 56], [58, 0.03, 46], [0, 0.03, -66], [0, 0.03, 66]].map((pos, i) => (
            <mesh key={`grass-${i}`} position={pos as [number, number, number]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                <circleGeometry args={[8, 22]} />
                <meshStandardMaterial color="#4d7f46" transparent opacity={0.55} />
            </mesh>
        ))}
        {[[-68, 0, -66], [68, 0, -64], [-64, 0, 64], [66, 0, 66], [0, 0, -72], [0, 0, 72], [-44, 0, 66], [44, 0, -66]].map((pos, i) => (
            <DetailedTree key={`tree-a-${i}`} position={pos as [number, number, number]} scale={1.12} />
        ))}
        {[[-36, 0, -44], [-28, 0, -56], [22, 0, -48], [40, 0, -38], [-38, 0, 46], [29, 0, 52], [8, 0, 70], [-10, 0, -70], [58, 0, 34], [-57, 0, -30]].map((pos, i) => (
            <GrassPatch key={`arena-patch-${i}`} position={pos as [number, number, number]} scale={1.45} />
        ))}
        {[[-124, 2, 0, 4, 250], [124, 2, 0, 4, 250], [0, 2, -124, 250, 4], [0, 2, 124, 250, 4]].map(([x, y, z, w, d], i) => (
            <mesh key={`wall-${i}`} position={[x as number, y as number, z as number]} castShadow receiveShadow>
                <boxGeometry args={[w as number, 4, d as number]} />
                <meshStandardMaterial color="#111827" />
            </mesh>
        ))}
        {[
            [-12, 0, -10],
            [14, 0, -8],
            [-16, 0, 14],
            [11, 0, 13],
            [0, 0, 18],
        ].map((pos, i) => (
            <EnterableBuilding key={i} position={pos as [number, number, number]} />
        ))}
        {[
            [-34, 5, 8, 12, 10, 12],
            [36, 5, -4, 12, 10, 12],
            [24, 4.5, 28, 10, 9, 10],
            [-28, 4.5, -30, 10, 9, 10],
        ].map(([x, y, z, w, h, d], i) => (
            <mesh key={`arena-ob-${i}`} position={[x as number, y as number, z as number]} castShadow receiveShadow>
                <boxGeometry args={[w as number, h as number, d as number]} />
                <meshStandardMaterial color="#1f2937" />
            </mesh>
        ))}
    </group>
);

const CityMap = () => (
    <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[280, 280]} />
            <meshStandardMaterial color="#616c74" roughness={0.9} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
            <planeGeometry args={[56, 280]} />
            <meshStandardMaterial color="#3b424a" metalness={0.08} roughness={0.86} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} receiveShadow>
            <planeGeometry args={[280, 56]} />
            <meshStandardMaterial color="#3b424a" metalness={0.08} roughness={0.86} />
        </mesh>
        {[[-56, 0.03, -56], [56, 0.03, -52], [-52, 0.03, 56], [56, 0.03, 56], [0, 0.03, 58], [0, 0.03, -58]].map((pos, i) => (
            <mesh key={`city-grass-${i}`} position={pos as [number, number, number]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                <circleGeometry args={[11, 24]} />
                <meshStandardMaterial color="#557f4f" transparent opacity={0.65} />
            </mesh>
        ))}
        {[[-46, 0, -48], [44, 0, -46], [-44, 0, 44], [46, 0, 46], [0, 0, -54], [0, 0, 54]].map((pos, i) => (
            <DetailedTree key={`tree-c-${i}`} position={pos as [number, number, number]} scale={1.2} leafColor="#3b8f49" />
        ))}
        {[
            [-22, 9, -18, '#8b97a1'],
            [24, 11, -16, '#7c8792'],
            [-26, 10, 20, '#98a2ad'],
            [20, 8, 18, '#7c8792'],
            [0, 12, 0, '#8b97a1'],
            [-6, 9, -30, '#8f99a3'],
            [10, 10, 30, '#88939e'],
            [-44, 10, -10, '#76828d'],
            [44, 10, 12, '#74808b'],
            [0, 9, 36, '#818d97'],
        ].map(([x, y, z, c], i) => (
            <mesh key={i} position={[x as number, y as number, z as number]} castShadow receiveShadow>
                <boxGeometry args={[22, (y as number) * 2.8, 22]} />
                <meshStandardMaterial color={c as string} />
            </mesh>
        ))}
        {[[-32, 0, -26], [-30, 0, -8], [-31, 0, 10], [31, 0, -24], [30, 0, 6], [30, 0, 28], [-8, 0, -30], [8, 0, 30]].map((pos, i) => (
            <GrassPatch key={`city-patch-${i}`} position={pos as [number, number, number]} scale={1.05} hue="#4a7d47" />
        ))}
    </group>
);

const DesertMap = () => (
    <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[300, 300]} />
            <meshStandardMaterial color="#8a6330" roughness={1} />
        </mesh>
        {[[-42, 1.2, -34], [36, 1.1, -28], [-26, 1.4, 36], [30, 1.25, 34], [4, 1.15, -40], [-8, 1.1, 44]].map((pos, i) => (
            <mesh key={`dune-${i}`} position={pos as [number, number, number]} receiveShadow>
                <sphereGeometry args={[9, 24, 24]} />
                <meshStandardMaterial color="#8d6731" roughness={1} />
            </mesh>
        ))}
        {[
            [-20, 1.4, -12],
            [15, 1.2, -18],
            [-8, 1.6, 15],
            [18, 1.5, 12],
            [0, 1.8, 0],
        ].map((pos, i) => (
            <mesh key={i} position={pos as [number, number, number]} castShadow receiveShadow>
                <cylinderGeometry args={[2.5, 3.6, 2.8, 8]} />
                <meshStandardMaterial color="#a87a3f" />
            </mesh>
        ))}
        {[[-40, 0, 10], [-35, 0, 24], [36, 0, 16], [42, 0, -10], [-12, 0, -34], [8, 0, 40]].map((pos, i) => (
            <mesh key={`dry-tree-${i}`} position={pos as [number, number, number]} castShadow receiveShadow>
                <cylinderGeometry args={[0.2, 0.32, 3.8, 7]} />
                <meshStandardMaterial color="#6d4a27" roughness={0.96} />
            </mesh>
        ))}
        {[[-34, 0, -20], [-30, 0, 34], [32, 0, 24], [30, 0, -30], [0, 0, 52], [0, 0, -52]].map((pos, i) => (
            <mesh key={`cactus-${i}`} position={pos as [number, number, number]} castShadow receiveShadow>
                <capsuleGeometry args={[0.45, 2.6, 6, 10]} />
                <meshStandardMaterial color="#5f8c43" roughness={0.9} />
            </mesh>
        ))}
    </group>
);

type GameViewProps = {
    itadoriTuning?: boolean;
};

export const GameView = ({ itadoriTuning = false }: GameViewProps) => {
    const { setScreen, selectedMap, player, takeDamage, addKill, addScore, heal, settings, roomCode } = useGameStore();
    const selectedCharacter = settings.selectedCharacter;
    const currentUser = useMemo(() => getCurrentUser() || 'player', []);
    const isMultiplayerSession = roomCode.trim().length > 0;
    const deathTransitionRef = useRef(false);
    const playerSnapshotRef = useRef<PlayerSnapshot>({ position: [0, 0, 0], rotationY: 0 });
    const enemyPositionsRef = useRef<Record<string, [number, number, number]>>({});
    const spawnPointsRef = useRef<[number, number, number][]>(SPAWN_POINTS.arena);
    const [abilityEffects, setAbilityEffects] = useState<AbilityEffect[]>([]);
    const [castEffects, setCastEffects] = useState<GojoCastEffect[]>([]);
    const [enemyAbilityEffects, setEnemyAbilityEffects] = useState<EnemyAbilityEffect[]>([]);
    const [impactEffects, setImpactEffects] = useState<ImpactEffect[]>([]);
    const [enemyRuntime, setEnemyRuntime] = useState<EnemyRuntime[]>([]);
    const [cooldowns, setCooldowns] = useState<Record<AbilityType, number>>({
        blue: 0,
        red: 0,
        purple: 0,
    });
    const [isTouchDevice, setIsTouchDevice] = useState(false);
    const [inventory, setInventory] = useState({
        medkit: 2,
        cooldownOrb: 1,
        soulShard: 0,
    });
    const [remotePlayers, setRemotePlayers] = useState<Record<string, RemotePlayerSnapshot>>({});
    const lastBroadcastRef = useRef<[number, number, number]>([0, 0, 0]);
    const touchMoveRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 });
    const [, setNowTick] = useState(0);

    useEffect(() => {
        const touchCapable = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
        setIsTouchDevice(touchCapable);
    }, []);

    const enemies = useMemo<EnemyConfig[]>(() => {
        if (selectedMap === 'city') {
            return [
                { id: 'e1', origin: [8, 0, -8], patrolRadius: 4.5, speed: 0.7 },
                { id: 'e2', origin: [-10, 0, 10], patrolRadius: 5, speed: 0.55 },
                { id: 'e3', origin: [18, 0, 14], patrolRadius: 3.2, speed: 0.8 },
                { id: 'e4', origin: [-18, 0, -16], patrolRadius: 3.8, speed: 0.62 },
            ];
        }

        if (selectedMap === 'desert') {
            return [
                { id: 'e1', origin: [12, 0, -10], patrolRadius: 6, speed: 0.42 },
                { id: 'e2', origin: [-14, 0, 16], patrolRadius: 5.5, speed: 0.47 },
                { id: 'e3', origin: [0, 0, -22], patrolRadius: 4.2, speed: 0.5 },
            ];
        }

        return [
            { id: 'e1', origin: [10, 0, -10], patrolRadius: 3.4, speed: 0.95 },
            { id: 'e2', origin: [-12, 0, 8], patrolRadius: 3.8, speed: 0.75 },
            { id: 'e3', origin: [4, 0, 18], patrolRadius: 3.1, speed: 0.88 },
            { id: 'e4', origin: [-16, 0, -14], patrolRadius: 3.6, speed: 0.82 },
            { id: 'e5', origin: [18, 0, 10], patrolRadius: 3.2, speed: 0.9 },
        ];
    }, [selectedMap]);

    const activeColliders = useMemo<BoxCollider[]>(() => {
        if (selectedMap === 'city') return CITY_COLLIDERS;
        if (selectedMap === 'desert') return DESERT_COLLIDERS;
        return ARENA_COLLIDERS;
    }, [selectedMap]);

    const activeMapLimit = MAP_BOUNDS[selectedMap] ?? 70;
    const activeSpawnPoints = SPAWN_POINTS[selectedMap] ?? SPAWN_POINTS.arena;

    useEffect(() => {
        spawnPointsRef.current = activeSpawnPoints;
    }, [activeSpawnPoints]);

    useEffect(() => {
        setEnemyRuntime(enemies.map((enemy) => ({
            ...enemy,
            healthMultiplier: enemy.healthMultiplier ?? 1,
            damageMultiplier: enemy.damageMultiplier ?? 1,
            modelScale: enemy.modelScale ?? 2,
            isBoss: enemy.isBoss ?? false,
            health: Math.floor(player.maxHealth * (enemy.healthMultiplier ?? 1)),
            maxHealth: Math.floor(player.maxHealth * (enemy.healthMultiplier ?? 1)),
            isDead: false,
            respawnToken: 0,
        })));
        enemyPositionsRef.current = Object.fromEntries(
            enemies.map((enemy) => [enemy.id, [enemy.origin[0], enemy.origin[1], enemy.origin[2]] as [number, number, number]])
        );
    }, [enemies, player.maxHealth]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (document.pointerLockElement) {
                    document.exitPointerLock();
                    return;
                }
                setScreen('menu');
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [setScreen]);

    useEffect(() => {
        const t = window.setInterval(() => setNowTick((v) => v + 1), 150);
        return () => window.clearInterval(t);
    }, []);

    useEffect(() => {
        if (player.health > 0) {
            deathTransitionRef.current = false;
        }
    }, [player.health]);

    useEffect(() => {
        if (!isMultiplayerSession) return;
        const unsubscribe = onMessage((msg: any) => {
            if (msg.type !== 'broadcast') return;
            const from = String(msg.from || '').trim();
            if (!from || from === currentUser) return;
            const payload = msg.payload || {};
            if (payload.type !== 'player:snapshot') return;
            const pos = payload.position;
            if (!Array.isArray(pos) || pos.length !== 3) return;
            setRemotePlayers((prev) => ({
                ...prev,
                [from]: {
                    position: [Number(pos[0]) || 0, Number(pos[1]) || 0, Number(pos[2]) || 0],
                    rotationY: Number(payload.rotationY) || 0,
                    characterId: isCharacterId(payload.characterId) ? payload.characterId : 'gojo',
                    moving: Boolean(payload.moving),
                    isDead: Boolean(payload.isDead),
                    lastSeen: Date.now(),
                },
            }));
        });
        return () => unsubscribe();
    }, [currentUser, isMultiplayerSession]);

    useEffect(() => {
        if (!isMultiplayerSession) return;
        const pushTimer = window.setInterval(() => {
            const nowPos = playerSnapshotRef.current.position;
            const prevPos = lastBroadcastRef.current;
            const dx = nowPos[0] - prevPos[0];
            const dz = nowPos[2] - prevPos[2];
            const moving = (dx * dx + dz * dz) > 0.0009;
            lastBroadcastRef.current = [nowPos[0], nowPos[1], nowPos[2]];
            broadcast(roomCode, {
                type: 'player:snapshot',
                position: nowPos,
                rotationY: playerSnapshotRef.current.rotationY,
                characterId: selectedCharacter,
                moving,
                isDead: player.health <= 0,
            }, currentUser);
        }, 90);
        const gcTimer = window.setInterval(() => {
            const now = Date.now();
            setRemotePlayers((prev) => {
                const next: Record<string, RemotePlayerSnapshot> = {};
                Object.entries(prev).forEach(([name, snap]) => {
                    if (now - snap.lastSeen < 4000) next[name] = snap;
                });
                return next;
            });
        }, 1000);
        return () => {
            window.clearInterval(pushTimer);
            window.clearInterval(gcTimer);
        };
    }, [currentUser, isMultiplayerSession, roomCode, selectedCharacter, player.health]);

    const damageEnemy = useCallback((enemyId: string, damage: number) => {
        setEnemyRuntime((prev) => prev.map((enemy) => {
            if (enemy.id !== enemyId || enemy.isDead) return enemy;
            const nextHealth = Math.max(0, enemy.health - damage);
            const nextDead = nextHealth <= 0;
            if (nextDead && !enemy.isDead) {
                addKill(1);
                addScore(enemy.isBoss ? 350 : 100);
                setInventory((inv) => ({
                    medkit: inv.medkit + 1,
                    cooldownOrb: inv.cooldownOrb + (Math.random() < 0.22 ? 1 : 0),
                    soulShard: inv.soulShard + 1,
                }));
                window.setTimeout(() => {
                    setEnemyRuntime((current) =>
                        current.map((e) => {
                            if (e.id !== enemyId || !e.isDead) return e;
                            const spawns = spawnPointsRef.current;
                            const randomSpawn = spawns[Math.floor(Math.random() * spawns.length)] ?? e.origin;
                            const respawnPos: [number, number, number] = [randomSpawn[0], 0, randomSpawn[2]];
                            enemyPositionsRef.current[e.id] = respawnPos;
                            return {
                                ...e,
                                origin: respawnPos,
                                health: e.maxHealth,
                                isDead: false,
                                respawnToken: e.respawnToken + 1,
                            };
                        })
                    );
                }, 1800);
            }
            return {
                ...enemy,
                health: nextHealth,
                isDead: nextDead,
            };
        }));
    }, [addKill, addScore]);

    const spawnImpact = useCallback((origin: [number, number, number], color: string) => {
        const id = `impact-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const effect: ImpactEffect = { id, origin, color, duration: 380 };
        setImpactEffects((prev) => [...prev, effect]);
        window.setTimeout(() => {
            setImpactEffects((prev) => prev.filter((e) => e.id !== id));
        }, effect.duration + 80);
    }, []);

    const applyAbilityDamage = useCallback((
        type: AbilityType,
        spawn: [number, number, number],
        direction: [number, number, number]
    ) => {
        const range = type === 'purple' ? 28 : type === 'red' ? 16 : 18;
        const laneRadius = type === 'purple' ? 4.5 : type === 'red' ? 3 : 2.6;
        const dir = new Vector3(direction[0], 0, direction[2]).normalize();
        const origin = new Vector3(spawn[0], 0, spawn[2]);
        const hitColor = type === 'blue' ? '#3b82f6' : type === 'red' ? '#ef4444' : '#a855f7';

        enemyRuntime.forEach((enemy) => {
            if (enemy.isDead) return;
            const posTuple = enemyPositionsRef.current[enemy.id];
            if (!posTuple) return;
            const enemyPos = new Vector3(posTuple[0], 0, posTuple[2]);
            const toEnemy = enemyPos.clone().sub(origin);
            const forwardDist = toEnemy.dot(dir);
            if (forwardDist < 0 || forwardDist > range) return;

            const closestPoint = origin.clone().addScaledVector(dir, forwardDist);
            const lateralDist = enemyPos.distanceTo(closestPoint);
            if (lateralDist <= laneRadius) {
                damageEnemy(enemy.id, ABILITY_DAMAGE[type]);
                spawnImpact([posTuple[0], posTuple[1] + 1.5, posTuple[2]], hitColor);
            }
        });
    }, [damageEnemy, enemyRuntime, spawnImpact]);

    const healEnemy = useCallback((enemyId: string, amount: number) => {
        if (amount <= 0) return;
        setEnemyRuntime((prev) =>
            prev.map((enemy) => {
                if (enemy.id !== enemyId || enemy.isDead) return enemy;
                return {
                    ...enemy,
                    health: Math.min(enemy.maxHealth, enemy.health + amount),
                };
            })
        );
    }, []);

    const handleEnemyAttack = useCallback((enemyId: string, amount: number, lifeStealRatio: number = 0) => {
        if (player.health <= 0) return;
        takeDamage(amount);
        if (lifeStealRatio > 0) {
            healEnemy(enemyId, Math.ceil(amount * lifeStealRatio));
        }
    }, [healEnemy, player.health, takeDamage]);

    const castEnemyAbility = useCallback((
        casterId: string,
        origin: [number, number, number],
        direction: [number, number, number],
        mode: 'projectile' | 'drain'
    ) => {
        const caster = enemyRuntime.find((enemy) => enemy.id === casterId);
        const damageMultiplier = caster?.damageMultiplier ?? 1;
        const damage = Math.ceil(
            (mode === 'drain' ? SUKUNA_DRAIN_DAMAGE : SUKUNA_ABILITY_DAMAGE) * damageMultiplier
        );
        const lifeStealRatio = Math.min(
            0.8,
            (mode === 'drain' ? 0.65 : SUKUNA_ABILITY_LIFESTEAL) * damageMultiplier
        );
        const id = `enemy-cast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const effect: EnemyAbilityEffect = {
            id,
            casterId,
            mode,
            origin,
            direction,
            duration: mode === 'drain' ? 1150 : SUKUNA_ABILITY_DURATION_MS,
            damage,
            lifeStealRatio,
        };
        setEnemyAbilityEffects((prev) => [...prev, effect]);
        window.setTimeout(() => {
            setEnemyAbilityEffects((prev) => prev.filter((e) => e.id !== id));
        }, effect.duration + 120);
    }, [enemyRuntime]);

    const castAbility = useCallback((type: AbilityType) => {
        const now = Date.now();
        if (now < cooldowns[type]) return;

        setCooldowns((prev) => ({
            ...prev,
            [type]: now + ABILITY_COOLDOWN_MS[type],
        }));

        const player = playerSnapshotRef.current;
        const forward = new Vector3(Math.sin(player.rotationY), 0, Math.cos(player.rotationY)).normalize();
        const spawn: [number, number, number] = [
            player.position[0] + forward.x * 1.4,
            player.position[1] + 1.4,
            player.position[2] + forward.z * 1.4,
        ];
        const direction: [number, number, number] = [forward.x, 0, forward.z];

        const id = `${type}-${now}-${Math.random().toString(36).slice(2, 7)}`;
        const effect: AbilityEffect = {
            id,
            type,
            origin: spawn,
            direction,
            duration: ABILITY_DURATION_MS[type],
            damage: ABILITY_DAMAGE[type],
        };
        setAbilityEffects((prev) => [...prev, effect]);
        const castFx: GojoCastEffect = {
            id: `cast-${id}`,
            type,
            origin: player.position,
            duration: 450,
        };
        setCastEffects((prev) => [...prev, castFx]);
        applyAbilityDamage(type, spawn, direction);
        window.setTimeout(() => {
            setAbilityEffects((prev) => prev.filter((e) => e.id !== id));
        }, effect.duration + 100);
        window.setTimeout(() => {
            setCastEffects((prev) => prev.filter((e) => e.id !== castFx.id));
        }, castFx.duration + 60);
    }, [applyAbilityDamage, cooldowns]);

    const useMedkit = useCallback(() => {
        setInventory((prev) => {
            if (prev.medkit <= 0 || player.health <= 0) return prev;
            heal(28);
            return { ...prev, medkit: prev.medkit - 1 };
        });
    }, [heal, player.health]);

    const useCooldownOrb = useCallback(() => {
        setInventory((prev) => {
            if (prev.cooldownOrb <= 0) return prev;
            const now = Date.now();
            setCooldowns((curr) => ({
                blue: Math.max(now, curr.blue - 2500),
                red: Math.max(now, curr.red - 2500),
                purple: Math.max(now, curr.purple - 2500),
            }));
            return { ...prev, cooldownOrb: prev.cooldownOrb - 1 };
        });
    }, []);

    useEffect(() => {
        const onAbilityKeyDown = (e: KeyboardEvent) => {
            if (e.repeat) return;
            if (e.key === '1') castAbility('blue');
            if (e.key === '2') castAbility('red');
            if (e.key === '3') castAbility('purple');
            if (e.key === '4') useMedkit();
            if (e.key === '5') useCooldownOrb();
        };

        window.addEventListener('keydown', onAbilityKeyDown);
        return () => window.removeEventListener('keydown', onAbilityKeyDown);
    }, [castAbility, useCooldownOrb, useMedkit]);

    const formatCooldown = (type: AbilityType) => {
        const left = Math.max(0, cooldowns[type] - Date.now());
        if (left <= 0) return 'READY';
        return `${(left / 1000).toFixed(1)}s`;
    };

    const handleCanvasClick = () => {
        if (isTouchDevice) return;
        if (!document.pointerLockElement) {
            document.body.requestPointerLock?.();
        }
    };

    const setTouchMove = (x: number, z: number) => {
        touchMoveRef.current = { x, z };
    };

    return (
        <div className="w-full h-screen bg-black relative" onClick={handleCanvasClick}>
            <Canvas
                shadows
                dpr={[1, 1.6]}
                camera={{ position: [0, 4, 10], fov: 52 }}
                gl={{ antialias: true }}
            >
                <Sky
                    distance={450000}
                    sunPosition={[70, 42, 60]}
                    turbidity={6}
                    rayleigh={1.2}
                    mieCoefficient={0.005}
                    mieDirectionalG={0.82}
                />
                <fog attach="fog" args={['#8aa7be', 95, 280]} />
                <ambientLight intensity={0.58} />
                <hemisphereLight intensity={0.56} groundColor="#3f5534" color="#dbeafe" />
                <directionalLight
                    castShadow
                    position={[24, 38, 16]}
                    intensity={1.45}
                    shadow-mapSize-width={2048}
                    shadow-mapSize-height={2048}
                    shadow-bias={-0.00008}
                />
                <pointLight position={[-18, 10, -14]} intensity={0.45} color="#93c5fd" />
                <pointLight position={[20, 9, 14]} intensity={0.38} color="#fb7185" />

                {selectedMap === 'city' && <CityMap />}
                {selectedMap === 'desert' && <DesertMap />}
                {selectedMap === 'arena' && <ArenaMap />}

                <Suspense fallback={null}>
                    <ThirdPersonPlayer
                        key={`player-${selectedCharacter}`}
                        characterId={selectedCharacter}
                        itadoriTuning={itadoriTuning}
                        touchMoveInput={isTouchDevice ? touchMoveRef : null}
                        colliders={activeColliders}
                        mapLimit={activeMapLimit}
                        isDead={player.health <= 0}
                        onDeathAnimationEnd={() => {
                            if (deathTransitionRef.current) return;
                            deathTransitionRef.current = true;
                            window.setTimeout(() => {
                                setScreen('menu');
                            }, 120);
                        }}
                        onSnapshot={(snapshot) => { playerSnapshotRef.current = snapshot; }}
                    />
                    {enemyRuntime.map((enemy) => (
                        <EnemyUnit
                            key={`${enemy.id}-${enemy.respawnToken}`}
                            enemy={enemy}
                            playerSnapshotRef={playerSnapshotRef}
                            onAttackPlayer={handleEnemyAttack}
                            onCastAbility={castEnemyAbility}
                            colliders={activeColliders}
                            mapLimit={activeMapLimit}
                            onPositionUpdate={(id, position) => {
                                enemyPositionsRef.current[id] = position;
                            }}
                        />
                    ))}
                    {Object.entries(remotePlayers).map(([name, snap]) => (
                        <RemotePlayerAvatar key={name} snapshot={snap} name={name} />
                    ))}
                </Suspense>
                {abilityEffects.map((effect) => (
                    <AbilityProjectile
                        key={effect.id}
                        effect={effect}
                        colliders={activeColliders}
                        mapLimit={activeMapLimit}
                        onEnd={(id) => setAbilityEffects((prev) => prev.filter((e) => e.id !== id))}
                        onWallImpact={spawnImpact}
                    />
                ))}
                {castEffects.map((effect) => (
                    <GojoCastAura key={effect.id} effect={effect} />
                ))}
                {enemyAbilityEffects.map((effect) => (
                    <EnemyAbilityProjectile
                        key={effect.id}
                        effect={effect}
                        playerSnapshotRef={playerSnapshotRef}
                        onHitPlayer={handleEnemyAttack}
                        onHitImpact={spawnImpact}
                        colliders={activeColliders}
                        mapLimit={activeMapLimit}
                        onEnd={(id) => setEnemyAbilityEffects((prev) => prev.filter((e) => e.id !== id))}
                        onWallImpact={spawnImpact}
                    />
                ))}
                {impactEffects.map((effect) => (
                    <WallImpactEffect key={effect.id} effect={effect} />
                ))}

            </Canvas>
            <div className="absolute top-3 left-3 sm:left-5 text-white z-20 max-w-[64vw] sm:max-w-none">
                <div className="rounded-xl border border-white/10 bg-[radial-gradient(circle_at_30%_20%,rgba(34,211,238,0.10),transparent_40%),radial-gradient(circle_at_80%_70%,rgba(239,68,68,0.10),transparent_45%),rgba(0,0,0,0.55)] p-3 backdrop-blur-md shadow-[0_20px_60px_rgba(0,0,0,0.55)]">
                    <p className="text-[10px] uppercase tracking-[0.26em] text-white/70">TACTICAL HUD</p>
                    <p className="text-xs mt-1 text-white/90">Operation: {selectedMap}</p>
                    <p className="text-sm mt-1">HP: {player.health} / {player.maxHealth}</p>
                    <p className="text-sm">Enemies active: {enemyRuntime.filter((e) => !e.isDead).length}</p>
                    <p className="text-xs text-white/55 mt-2">{isTouchDevice ? 'Touch controls: Move pad + Skill buttons' : 'Click to mouse-look, WASD move, 1/2/3 skills, 4/5 items, ESC'}</p>
                    <div className="mt-2 border-t border-white/10 pt-2 text-xs">
                        <p className="text-cyan-200/90">Blue [1]: {formatCooldown('blue')}</p>
                        <p className="text-rose-200/90">Red [2]: {formatCooldown('red')}</p>
                        <p className="text-fuchsia-200/90">Hollow Purple [3]: {formatCooldown('purple')}</p>
                    </div>
                </div>
            </div>
            <div className="absolute top-3 right-3 sm:right-5 text-white z-20 min-w-[190px] sm:min-w-[240px]">
                <div className="rounded-xl border border-white/10 bg-[radial-gradient(circle_at_30%_20%,rgba(34,211,238,0.10),transparent_40%),radial-gradient(circle_at_80%_70%,rgba(239,68,68,0.10),transparent_45%),rgba(0,0,0,0.55)] p-3 backdrop-blur-md shadow-[0_20px_60px_rgba(0,0,0,0.55)]">
                    <p className="text-[10px] uppercase tracking-[0.26em] text-white/70">LOADOUT</p>
                    <p className="text-xs mt-2 text-emerald-300">Medkit [4]: {inventory.medkit}</p>
                    <p className="text-xs text-cyan-300">Cooldown Orb [5]: {inventory.cooldownOrb}</p>
                    <p className="text-xs text-amber-300">Soul Shard: {inventory.soulShard}</p>
                    <p className="text-[11px] text-white/55 mt-2">Enemy AI: projectile + drain, lifesteal enabled.</p>
                    {isMultiplayerSession && (
                        <div className="mt-2 border-t border-white/10 pt-2">
                            <p className="text-[11px] uppercase tracking-widest text-cyan-300">Party</p>
                            <p className="text-[11px] text-zinc-300">You: {currentUser}</p>
                            {Object.keys(remotePlayers).length === 0 && (
                                <p className="text-[11px] text-zinc-500">Waiting for teammate...</p>
                            )}
                            {Object.keys(remotePlayers).map((name) => (
                                <p key={name} className="text-[11px] text-zinc-200">{name}</p>
                            ))}
                        </div>
                    )}
                </div>
            </div>
            <div className="absolute top-3 left-1/2 -translate-x-1/2 w-[260px] sm:w-[420px] text-white z-20">
                <div className="rounded-xl border border-white/10 bg-black/50 px-3 py-2 backdrop-blur-md shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
                    <div className="flex items-end justify-between">
                        <p className="text-[11px] tracking-widest text-zinc-300">VITALS</p>
                        <p className="text-[11px] text-white/80">{player.health} / {player.maxHealth}</p>
                    </div>
                    <div className="mt-2 h-3 w-full rounded-full bg-zinc-800/90 border border-white/10 overflow-hidden">
                        <div
                            className="h-full bg-[linear-gradient(90deg,rgba(34,211,238,0.9),rgba(16,185,129,0.9),rgba(250,204,21,0.9))] transition-all duration-200"
                            style={{ width: `${Math.max(0, Math.min(100, (player.health / player.maxHealth) * 100))}%` }}
                        />
                    </div>
                </div>
            </div>
            {isTouchDevice && (
                <>
                    <div className="absolute bottom-4 left-4 z-20 grid grid-cols-3 grid-rows-3 gap-1 select-none">
                        <div />
                        <button
                            className="h-12 w-12 rounded-md border border-zinc-600 bg-black/55 text-white"
                            onTouchStart={() => setTouchMove(0, 1)}
                            onTouchEnd={() => setTouchMove(0, 0)}
                            onTouchCancel={() => setTouchMove(0, 0)}
                        >^</button>
                        <div />
                        <button
                            className="h-12 w-12 rounded-md border border-zinc-600 bg-black/55 text-white"
                            onTouchStart={() => setTouchMove(-1, 0)}
                            onTouchEnd={() => setTouchMove(0, 0)}
                            onTouchCancel={() => setTouchMove(0, 0)}
                        >&lt;</button>
                        <button
                            className="h-12 w-12 rounded-md border border-zinc-600 bg-black/55 text-white"
                            onTouchStart={() => setTouchMove(0, 0)}
                            onTouchEnd={() => setTouchMove(0, 0)}
                        >o</button>
                        <button
                            className="h-12 w-12 rounded-md border border-zinc-600 bg-black/55 text-white"
                            onTouchStart={() => setTouchMove(1, 0)}
                            onTouchEnd={() => setTouchMove(0, 0)}
                            onTouchCancel={() => setTouchMove(0, 0)}
                        >&gt;</button>
                        <div />
                        <button
                            className="h-12 w-12 rounded-md border border-zinc-600 bg-black/55 text-white"
                            onTouchStart={() => setTouchMove(0, -1)}
                            onTouchEnd={() => setTouchMove(0, 0)}
                            onTouchCancel={() => setTouchMove(0, 0)}
                        >v</button>
                        <div />
                    </div>
                    <div className="absolute bottom-4 right-4 z-20 grid grid-cols-3 gap-2">
                        <button className="h-11 w-11 rounded-full bg-blue-600/80 text-white text-xs" onTouchStart={() => castAbility('blue')}>1</button>
                        <button className="h-11 w-11 rounded-full bg-red-600/80 text-white text-xs" onTouchStart={() => castAbility('red')}>2</button>
                        <button className="h-11 w-11 rounded-full bg-purple-600/80 text-white text-xs" onTouchStart={() => castAbility('purple')}>3</button>
                        <button className="h-11 w-11 rounded-full bg-emerald-600/80 text-white text-xs" onTouchStart={useMedkit}>4</button>
                        <button className="h-11 w-11 rounded-full bg-cyan-600/80 text-white text-xs" onTouchStart={useCooldownOrb}>5</button>
                        <button className="h-11 w-11 rounded-full bg-zinc-700/80 text-white text-xs" onTouchStart={() => setScreen('menu')}>ESC</button>
                    </div>
                </>
            )}
        </div>
    );
};
