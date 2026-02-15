import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF, Environment, Center } from '@react-three/drei';
import { Group, MathUtils } from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { useGameStore } from '@/stores/gameStore';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { changePassword, createTelegramLinkCode, getCurrentUser, linkTelegram, login, logout, register } from '@/lib/profileAuth';
import { CHARACTER_ASSETS, type CharacterId } from '@/config/characterAssets';

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
    constructor(props: any) {
        super(props);
        this.state = { hasError: false };
    }
    static getDerivedStateFromError() {
        return { hasError: true };
    }
    componentDidCatch(error: any) {
        console.error("3D Model Error:", error);
    }
    render() {
        if (this.state.hasError) return <mesh><boxGeometry /><meshStandardMaterial color="red" /></mesh>;
        return this.props.children;
    }
}

const Model = ({ characterId }: { characterId: CharacterId }) => {
    const { scene } = useGLTF(CHARACTER_ASSETS[characterId].modelPath);
    const model = useMemo(() => skeletonClone(scene), [scene]);
    const modelRef = useRef<Group>(null);

    useFrame(({ clock }) => {
        const model = modelRef.current;
        if (!model) return;

        const t = clock.getElapsedTime();
        model.position.y = MathUtils.lerp(model.position.y, Math.sin(t * 2.2) * 0.02, 0.2);
        model.rotation.y += 0.0022;
    });

    return (
        <group ref={modelRef}>
            <primitive object={model} />
        </group>
    );
};

useGLTF.preload('/models/characters/gojo/model.glb');
useGLTF.preload('/models/characters/itadori/model.glb');
useGLTF.preload('/models/characters/geto/model.glb');
useGLTF.preload('/models/characters/nobara/model.glb');

export const MainMenu = () => {
    const { setScreen, settings, updateSettings } = useGameStore();
    const [profileOpen, setProfileOpen] = useState(false);
    const [currentUser, setCurrentUser] = useState<string | null>(null);
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [oldPassword, setOldPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [mode, setMode] = useState<'login' | 'register'>('login');
    const [telegramUsername, setTelegramUsername] = useState('');
    const [telegramLinkCode, setTelegramLinkCode] = useState('');
    const [message, setMessage] = useState('');
    const isUz = settings.language === 'uz';
    const t = {
        subtitle: isUz ? "Taktik Operatsiyalar Simulyatori" : "Tactical Operations Simulator",
        deploy: isUz ? "BOSHLASH" : "DEPLOY",
        multiplayer: isUz ? "KO'P O'YINCHI" : "MULTIPLAYER",
        operations: isUz ? "OPERATSIYALAR" : "OPERATIONS",
        settings: isUz ? "SOZLAMALAR" : "SETTINGS",
        systemStatus: isUz ? "Tizim holati: Onlayn" : "System Status: Online",
        profile: isUz ? "Profil" : "Profile",
        open: isUz ? "Ochish" : "Open",
        close: isUz ? "Yopish" : "Close",
        notLoggedIn: isUz ? "Login qilinmagan" : "Not logged in",
        login: "Login",
        register: isUz ? "Ro'yxatdan o'tish" : "Register",
        username: isUz ? "Login" : "Username",
        password: isUz ? "Parol" : "Password",
        createAccount: isUz ? "Akkaunt yaratish" : "Create Account",
        oldPassword: isUz ? "Eski parol" : "Old password",
        newPassword: isUz ? "Yangi parol" : "New password",
        changePassword: isUz ? "Parolni almashtirish" : "Change Password",
        linkTelegram: isUz ? "Telegram ulash" : "Link Telegram",
        createLinkCode: isUz ? "BOT CODE YARATISH" : "CREATE BOT CODE",
        botCode: isUz ? "Bot uchun kod" : "Bot link code",
        botInstruction: isUz ? "Botga /connect <kod> yuboring" : "Send /connect <code> to bot",
        telegramUsername: isUz ? "Telegram username (@siz)" : "Telegram username (@you)",
        logout: isUz ? "Chiqish" : "Logout",
        err: isUz ? "Xatolik" : "Error",
        loginOk: isUz ? "Muvaffaqiyatli login bo'ldi" : "Logged in successfully",
        registerOk: isUz ? "Akkaunt yaratildi" : "Account created",
        logoutOk: isUz ? "Chiqildi" : "Logged out",
        passChanged: isUz ? "Parol yangilandi" : "Password changed",
        characterSelect: isUz ? "Personaj tanlash" : "Character Select",
    };
    const selectedCharacter = settings.selectedCharacter;
    const selectedAsset = CHARACTER_ASSETS[selectedCharacter];
    const characterCards: Array<{ id: CharacterId; label: string; file: string }> = [
        { id: 'gojo', label: CHARACTER_ASSETS.gojo.label, file: CHARACTER_ASSETS.gojo.modelPath.replace('/models/', '') },
        { id: 'itadori', label: CHARACTER_ASSETS.itadori.label, file: CHARACTER_ASSETS.itadori.modelPath.replace('/models/', '') },
    ];

    useEffect(() => {
        setCurrentUser(getCurrentUser());
    }, []);

    const reloadCurrentUser = () => setCurrentUser(getCurrentUser());

    const handleLogin = async () => {
        const res = await login(username, password);
        if (!res.ok) return setMessage(res.message || t.err);
        setMessage(t.loginOk);
        setUsername('');
        setPassword('');
        reloadCurrentUser();
    };

    const handleRegister = async () => {
        const res = await register(username, password);
        if (!res.ok) return setMessage(res.message || t.err);
        setMessage(t.registerOk);
        setUsername('');
        setPassword('');
        reloadCurrentUser();
    };

    const handleLogout = () => {
        logout();
        reloadCurrentUser();
        setMessage(t.logoutOk);
    };

    const handleChangePassword = async () => {
        if (!currentUser) return;
        const res = await changePassword(currentUser, oldPassword, newPassword);
        if (!res.ok) return setMessage(res.message || t.err);
        setMessage(t.passChanged);
        setOldPassword('');
        setNewPassword('');
    };

    const handleLinkTelegram = async () => {
        if (!currentUser) return;
        const res = await linkTelegram(currentUser, telegramUsername);
        if (!res.ok) return setMessage(res.message || t.err);
        setTelegramUsername('');
        setMessage(isUz ? "Telegram ulandi" : "Telegram linked");
    };

    const handleCreateLinkCode = async () => {
        if (!currentUser) return;
        const res = await createTelegramLinkCode(currentUser);
        if (!res.ok || !res.code) return setMessage(res.message || t.err);
        setTelegramLinkCode(res.code);
        setMessage(`${t.botInstruction}: ${res.code}`);
    };

    return (
        <div className="relative w-full h-screen bg-black overflow-hidden">
            {/* Stylized backdrop layers */}
            <div className="absolute inset-0 z-0 pointer-events-none">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_72%_32%,rgba(239,68,68,0.28),transparent_42%),radial-gradient(circle_at_22%_72%,rgba(34,211,238,0.16),transparent_36%),linear-gradient(180deg,#010205_0%,#050b14_50%,#020304_100%)]" />
                <div className="absolute inset-0 opacity-[0.17] [background-image:linear-gradient(rgba(255,255,255,0.2)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.15)_1px,transparent_1px)] [background-size:42px_42px]" />
                <div className="absolute -right-36 top-1/4 h-96 w-96 rounded-full bg-red-600/24 blur-[130px]" />
                <div className="absolute -left-24 bottom-10 h-80 w-80 rounded-full bg-cyan-500/20 blur-[120px]" />
                
            </div>

            {/* 3D Background */}
            <div className="absolute inset-0 z-[2]">
                <Canvas camera={{ position: [0, 1.0, 70], fov: 45 }}>
                    <ambientLight intensity={1} />
                    <spotLight position={[5, 10, 5]} angle={0.3} penumbra={1} intensity={2} />
                    <pointLight position={[-5, 5, -5]} intensity={1} />

                    <Suspense fallback={null}>
                        <ErrorBoundary>
                            <group position={selectedAsset.menuPosition}>
                                <Center>
                                    <group scale={selectedAsset.menuScale}>
                                        <Model key={`menu-model-${selectedCharacter}`} characterId={selectedCharacter} />
                                    </group>
                                </Center>
                            </group>
                        </ErrorBoundary>
                        <Environment preset="city" />
                    </Suspense>

                    <OrbitControls
                        enablePan={false}
                        minPolarAngle={Math.PI / 2.5}
                        maxPolarAngle={Math.PI / 1.8}
                    />
                </Canvas>
            </div>

            {/* Profile Panel */}
            <div className="absolute right-3 top-3 md:right-6 md:top-6 z-20 pointer-events-auto">
                <Card className="w-[calc(100vw-1.5rem)] max-w-80 p-3 md:p-4 bg-black/56 border-white/10 backdrop-blur-lg shadow-[0_24px_65px_rgba(0,0,0,0.45)]">
                    <div className="flex items-center justify-between mb-3">
                        <p className="text-[11px] uppercase tracking-[0.22em] text-zinc-300">{t.profile}</p>
                        <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 border-zinc-600 text-white bg-zinc-900/70 hover:bg-zinc-800"
                            onClick={() => setProfileOpen((v) => !v)}
                        >
                            {profileOpen ? t.close : t.open}
                        </Button>
                    </div>

                    <p className="text-xs text-zinc-400 mb-2">
                        {currentUser ? `User: ${currentUser}` : t.notLoggedIn}
                    </p>

                    {profileOpen && (
                        <div className="space-y-2">
                            {!currentUser && (
                                <>
                                    <div className="flex gap-2">
                                        <Button
                                            size="sm"
                                            className={`h-8 flex-1 ${mode === 'login' ? 'bg-red-600 hover:bg-red-700' : 'bg-zinc-800 hover:bg-zinc-700'}`}
                                            onClick={() => setMode('login')}
                                        >
                                            {t.login}
                                        </Button>
                                        <Button
                                            size="sm"
                                            className={`h-8 flex-1 ${mode === 'register' ? 'bg-red-600 hover:bg-red-700' : 'bg-zinc-800 hover:bg-zinc-700'}`}
                                            onClick={() => setMode('register')}
                                        >
                                            {t.register}
                                        </Button>
                                    </div>
                                    <input
                                        className="w-full h-9 rounded bg-zinc-900 border border-zinc-700 px-3 text-sm text-white"
                                        placeholder={t.username}
                                        value={username}
                                        onChange={(e) => setUsername(e.target.value)}
                                    />
                                    <input
                                        type="password"
                                        className="w-full h-9 rounded bg-zinc-900 border border-zinc-700 px-3 text-sm text-white"
                                        placeholder={t.password}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                    />
                                    <Button
                                        className="w-full h-9 bg-red-600 hover:bg-red-700 text-white"
                                        onClick={mode === 'login' ? handleLogin : handleRegister}
                                    >
                                        {mode === 'login' ? t.login : t.createAccount}
                                    </Button>
                                </>
                            )}

                            {currentUser && (
                                <>
                                    <input
                                        type="password"
                                        className="w-full h-9 rounded bg-zinc-900 border border-zinc-700 px-3 text-sm text-white"
                                        placeholder={t.oldPassword}
                                        value={oldPassword}
                                        onChange={(e) => setOldPassword(e.target.value)}
                                    />
                                    <input
                                        type="password"
                                        className="w-full h-9 rounded bg-zinc-900 border border-zinc-700 px-3 text-sm text-white"
                                        placeholder={t.newPassword}
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                    />
                                    <Button
                                        className="w-full h-9 bg-red-600 hover:bg-red-700 text-white"
                                        onClick={handleChangePassword}
                                    >
                                        {t.changePassword}
                                    </Button>
                                    <input
                                        className="w-full h-9 rounded bg-zinc-900 border border-zinc-700 px-3 text-sm text-white"
                                        placeholder={t.telegramUsername}
                                        value={telegramUsername}
                                        onChange={(e) => setTelegramUsername(e.target.value)}
                                    />
                                    <Button
                                        className="w-full h-9 bg-cyan-700 hover:bg-cyan-600 text-white"
                                        onClick={handleLinkTelegram}
                                    >
                                        {t.linkTelegram}
                                    </Button>
                                    <Button
                                        className="w-full h-9 bg-indigo-700 hover:bg-indigo-600 text-white"
                                        onClick={handleCreateLinkCode}
                                    >
                                        {t.createLinkCode}
                                    </Button>
                                    {telegramLinkCode && (
                                        <div className="rounded border border-indigo-500/40 bg-indigo-500/10 p-2">
                                            <p className="text-[10px] uppercase tracking-widest text-indigo-200">{t.botCode}</p>
                                            <p className="text-sm text-white font-semibold tracking-[0.2em]">{telegramLinkCode}</p>
                                            <p className="text-[11px] text-zinc-300 mt-1">{t.botInstruction}</p>
                                        </div>
                                    )}
                                    <Button
                                        variant="outline"
                                        className="w-full h-9 border-zinc-700 text-white hover:bg-white/10 bg-transparent"
                                        onClick={handleLogout}
                                    >
                                        {t.logout}
                                    </Button>
                                </>
                            )}

                            {message && <p className="text-xs text-zinc-300">{message}</p>}
                        </div>
                    )}
                </Card>
            </div>

            {/* UI Overlay */}
            <div className="absolute inset-0 flex items-end md:items-center justify-start p-3 sm:p-5 md:p-20 z-10 pointer-events-none">
                <Card className="w-full max-w-sm md:w-[460px] p-5 md:p-8 bg-[linear-gradient(160deg,rgba(6,10,18,0.88),rgba(5,15,20,0.72))] backdrop-blur-lg border-white/10 pointer-events-auto animate-in slide-in-from-left-10 duration-500 shadow-[0_30px_95px_rgba(0,0,0,0.55)]">
                    <div className="space-y-6">
                        <div className="space-y-2">
                            <p className="text-[10px] uppercase tracking-[0.32em] text-cyan-200/70">Combat Interface</p>
                            <h1 className="max-w-full text-[clamp(1.2rem,2.3vw,2rem)] font-black tracking-[-0.02em] text-white leading-[0.98]">
                                SHADOW<span className="text-red-600">STRIKE</span>
                            </h1>
                            <p className="text-zinc-400 text-sm">{t.subtitle}</p>
                        </div>

                        <div className="space-y-3">
                            <Button
                                className="w-full text-base md:text-lg h-12 md:h-[52px] rounded-xl bg-gradient-to-r from-red-600 to-rose-500 hover:from-red-500 hover:to-rose-400 text-white border-none shadow-[0_10px_28px_rgba(239,68,68,0.35)]"
                                onClick={() => setScreen('game')}
                            >
                                {t.deploy}
                            </Button>
                            <Button
                                variant="outline"
                                className="w-full text-base md:text-lg h-12 md:h-[52px] rounded-xl border-zinc-600 text-white hover:bg-white/10 hover:text-white bg-zinc-900/40"
                                onClick={() => setScreen('multiplayer')}
                            >
                                {t.multiplayer}
                            </Button>
                            <Button
                                variant="outline"
                                className="w-full text-base md:text-lg h-12 md:h-[52px] rounded-xl border-zinc-600 text-white hover:bg-white/10 hover:text-white bg-zinc-900/40"
                                onClick={() => setScreen('mapSelect')}
                            >
                                {t.operations}
                            </Button>
                            <Button
                                variant="outline"
                                className="w-full text-base md:text-lg h-12 md:h-[52px] rounded-xl border-zinc-600 text-white hover:bg-white/10 hover:text-white bg-zinc-900/40"
                                onClick={() => setScreen('settings')}
                            >
                                {t.settings}
                            </Button>
                        </div>

                        <div className="bg-zinc-900/55 p-3 rounded-xl border border-white/10">
                            <p className="text-[11px] text-zinc-400 text-center uppercase tracking-[0.22em]">
                                {t.systemStatus}
                            </p>
                        </div>
                    </div>
                </Card>
            </div>

            {/* Character Select Area */}
            <div className="absolute left-3 right-3 bottom-3 md:left-auto md:right-8 md:bottom-10 z-20 md:w-[470px] pointer-events-auto">
                <Card className="p-4 bg-black/50 backdrop-blur-lg border-cyan-300/15 shadow-[0_20px_60px_rgba(0,0,0,0.42)]">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-zinc-300 mb-3">{t.characterSelect}</p>
                    <div className="grid grid-cols-2 gap-2">
                        {characterCards.map((char) => {
                            const active = char.id === selectedCharacter;
                            return (
                                <Button
                                    key={char.id}
                                    variant="outline"
                                    className={`h-[74px] rounded-xl text-left justify-start border-zinc-600 ${active ? 'bg-red-600/20 border-red-500 text-white shadow-[0_0_0_1px_rgba(239,68,68,0.35),0_14px_35px_rgba(239,68,68,0.16)]' : 'text-zinc-200 bg-black/40 hover:bg-white/10'}`}
                                    onClick={() => updateSettings({ selectedCharacter: char.id })}
                                >
                                    <span className="flex flex-col leading-tight">
                                        <span className="font-semibold">{char.label}</span>
                                        <span className="text-[10px] text-zinc-400">{char.file}</span>
                                    </span>
                                </Button>
                            );
                        })}
                    </div>
                </Card>
            </div>

            
        </div>
    );
};
