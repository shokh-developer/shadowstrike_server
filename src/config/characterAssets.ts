export type CharacterId = 'gojo' | 'itadori' | 'geto' | 'nobara';

export type CharacterAssets = {
    label: string;
    modelPath: string;
    menuScale: number;
    menuPosition: [number, number, number];
    gameScale: number;
    gameModelOffset?: [number, number, number];
    gameCameraOffset?: [number, number, number];
    walkAnimPath: string;
    idleAnimPath: string;
    deathAnimPath: string;
};

export const CHARACTER_ASSETS: Record<CharacterId, CharacterAssets> = {
    gojo: {
        label: 'Gojo',
        modelPath: '/models/characters/gojo/model.glb',
        menuScale: 0.43,
        menuPosition: [1.55, -1.35, 0],
        gameScale: 0.025,
        gameModelOffset: [0, 0, 0],
        gameCameraOffset: [0, 0, 0],
        walkAnimPath: '/models/characters/gojo/anims/Walking%20(1).fbx',
        idleAnimPath: '/models/characters/gojo/anims/Standing%20Idle.fbx',
        deathAnimPath: '/models/characters/gojo/anims/Standing%20React%20Death%20Backward.fbx',
    },
    itadori: {
        label: 'Itadori',
        modelPath: '/models/characters/itadori/model.glb',
        menuScale: 13.0,
        menuPosition: [1.55, -1.0, 0],
        gameScale: 0.78,
        gameModelOffset: [0, 0.95, 0],
        gameCameraOffset: [0, 0.12, 0],
        walkAnimPath: '/models/characters/itadori/anims/Walking.fbx',
        idleAnimPath: '/models/characters/itadori/anims/Standing%20Idle.fbx',
        deathAnimPath: '/models/characters/itadori/anims/Standing%20React%20Death%20Backward.fbx',
    },
    geto: {
        label: 'Suguru Geto',
        modelPath: '/models/characters/geto/model.glb',
        menuScale: 0.43,
        menuPosition: [1.55, -1.35, 0],
        gameScale: 0.025,
        gameModelOffset: [0, 0, 0],
        gameCameraOffset: [0, 0, 0],
        walkAnimPath: '/models/characters/geto/anims/Walking.fbx',
        idleAnimPath: '/models/characters/geto/anims/Standing%20Idle.fbx',
        deathAnimPath: '/models/characters/geto/anims/Standing%20React%20Death%20Backward.fbx',
    },
    nobara: {
        label: 'Nobara Kugisaki',
        modelPath: '/models/characters/nobara/model.glb',
        menuScale: 0.43,
        menuPosition: [1.55, -1.35, 0],
        gameScale: 0.025,
        gameModelOffset: [0, 0, 0],
        gameCameraOffset: [0, 0, 0],
        walkAnimPath: '/models/characters/nobara/anims/Walking.fbx',
        idleAnimPath: '/models/characters/nobara/anims/Standing%20Idle.fbx',
        deathAnimPath: '/models/characters/nobara/anims/Standing%20React%20Death%20Backward.fbx',
    },
};
