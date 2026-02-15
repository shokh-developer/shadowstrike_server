import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ArrowLeft, Users, Wifi } from 'lucide-react';
import { close, getWsUrl, hostRoom, joinRoom, onMessage, setWsUrl } from '@/lib/multiplayer';
import { getCurrentUser, login, logout, register } from '@/lib/profileAuth';

export const MultiplayerMenu = () => {
    const { setScreen, roomCode, setRoomCode, settings, setIsHost, addConnectedPlayer } = useGameStore();
    const [status, setStatus] = useState('');
    const [busy, setBusy] = useState(false);
    const [serverUrl, setServerUrlState] = useState('');
    const [joinInput, setJoinInput] = useState('');
    const [hostedCode, setHostedCode] = useState('');
    const [participants, setParticipants] = useState<string[]>([]);
    const [currentUser, setCurrentUser] = useState<string | null>(null);
    const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
    const [authName, setAuthName] = useState('');
    const [authPass, setAuthPass] = useState('');
    const pendingTimeoutRef = useRef<number | null>(null);
    const isUz = settings.language === 'uz';
    const t = useMemo(() => ({
        title: isUz ? "Ko'p o'yinchi" : "Multiplayer",
        joinLobby: isUz ? "Lobbiga kirish" : "Join Lobby",
        enterRoomCode: isUz ? "Xona kodini kiriting" : "Enter Room Code",
        join: isUz ? "KIRISH" : "JOIN",
        or: isUz ? "Yoki" : "Or",
        createParty: isUz ? "Partiya yaratish" : "Create Party",
        createNewLobby: isUz ? "YANGI LOBBI YARATISH" : "CREATE NEW LOBBY",
        account: isUz ? "Account" : "Account",
        login: isUz ? "Kirish" : "Login",
        register: isUz ? "Ro'yxatdan o'tish" : "Register",
        username: isUz ? "Login" : "Username",
        password: isUz ? "Parol" : "Password",
        logout: isUz ? "Chiqish" : "Logout",
        notLoggedIn: isUz ? "Accountga kiring" : "Please login to account",
        loginOk: isUz ? "Accountga kirildi" : "Logged in",
        roomCard: isUz ? "Xona ID" : "Room ID",
        copyId: isUz ? "ID nusxa olish" : "Copy ID",
        copyInvite: isUz ? "Taklif nusxa olish" : "Copy Invite",
        copied: isUz ? "ID nusxalandi" : "ID copied",
        inviteCopied: isUz ? "Taklif nusxalandi" : "Invite copied",
        startMatch: isUz ? "O'YINNI BOSHLASH" : "START MATCH",
        members: isUz ? "Ulanganlar" : "Members",
        missingCode: isUz ? "Xona kodini kiriting" : "Please enter a room code",
        connecting: isUz ? "Ulanilmoqda..." : "Connecting...",
        hosted: isUz ? "Lobbi yaratildi. Do'stingiz shu ID bilan kiradi." : "Lobby created. Your friend can join with this ID.",
        joined: isUz ? "Lobbiga ulandingiz" : "Joined lobby",
        joinFail: isUz ? "Xona topilmadi yoki server ishlamayapti" : "Room not found or server is offline",
        roomClosed: isUz ? "Xona yopildi" : "Room closed",
        playerJoined: isUz ? "Yangi o'yinchi qo'shildi" : "A player joined",
        socketError: isUz ? "Serverga ulanib bo'lmadi" : "Cannot connect to server",
        serverLabel: isUz ? "Server URL" : "Server URL",
        saveServer: isUz ? "Saqlash" : "Save",
        serverSaved: isUz ? "Server manzil saqlandi" : "Server URL saved",
    }), [isUz]);

    useEffect(() => {
        setServerUrlState(getWsUrl());
        setCurrentUser(getCurrentUser());
        setJoinInput(roomCode);
    }, []);

    useEffect(() => {
        const clearPending = () => {
            if (pendingTimeoutRef.current !== null) {
                window.clearTimeout(pendingTimeoutRef.current);
                pendingTimeoutRef.current = null;
            }
        };

        const handleMessage = (msg: any) => {
            if (msg.type === 'host:ack') {
                clearPending();
                setBusy(false);
                const code = String(msg.roomCode || roomCode || '').toUpperCase();
                setHostedCode(code);
                setParticipants(currentUser ? [currentUser] : []);
                setStatus(t.hosted);
                return;
            }
            if (msg.type === 'join:ok') {
                clearPending();
                setBusy(false);
                if (currentUser) setParticipants([currentUser]);
                setStatus(t.joined);
                setScreen('game');
                return;
            }
            if (msg.type === 'join:fail') {
                clearPending();
                setBusy(false);
                setStatus(msg.message || t.joinFail);
                return;
            }
            if (msg.type === 'socket:error' || msg.type === 'socket:close') {
                clearPending();
                setBusy(false);
                const tried = msg?.payload?.candidates?.join(' | ');
                setStatus(tried ? `${t.socketError}: ${tried}` : `${t.socketError}: ${getWsUrl()}`);
                return;
            }
            if (msg.type === 'room:closed') {
                setBusy(false);
                setStatus(t.roomClosed);
                return;
            }
            if (msg.type === 'player:joined') {
                const name = msg.name || 'Player';
                addConnectedPlayer(name);
                setParticipants((prev) => (prev.includes(name) ? prev : [...prev, name]));
                setStatus(`${t.playerJoined}: ${name}`);
            }
        };

        const unsubscribe = onMessage(handleMessage);

        return () => {
            clearPending();
            unsubscribe();
        };
    }, [addConnectedPlayer, currentUser, roomCode, setScreen, t.hosted, t.joinFail, t.joined, t.playerJoined, t.roomClosed, t.socketError]);

    const normalizeCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

    const createRoomCode = () => {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let next = '';
        for (let i = 0; i < 6; i += 1) {
            next += chars[Math.floor(Math.random() * chars.length)];
        }
        return next;
    };

    const clearPendingTimer = () => {
        if (pendingTimeoutRef.current !== null) {
            window.clearTimeout(pendingTimeoutRef.current);
            pendingTimeoutRef.current = null;
        }
    };

    const handleJoin = () => {
        if (!currentUser) {
            setStatus(t.notLoggedIn);
            return;
        }
        let code = normalizeCode(joinInput);
        if (joinInput.includes('#')) {
            const [maybeUrl, maybeRoom] = joinInput.split('#');
            if (maybeUrl?.startsWith('ws://') || maybeUrl?.startsWith('wss://')) {
                setWsUrl(maybeUrl.trim());
                setServerUrlState(maybeUrl.trim());
                close();
            }
            code = normalizeCode(maybeRoom || '');
        }
        if (!code) {
            setStatus(t.missingCode);
            return;
        }
        clearPendingTimer();
        setHostedCode('');
        setBusy(true);
        setIsHost(false);
        setRoomCode(code);
        setJoinInput(code);
        setStatus(t.connecting);
        pendingTimeoutRef.current = window.setTimeout(() => {
            setBusy(false);
            setStatus(`${t.socketError}: ${getWsUrl()}`);
        }, 15000);
        joinRoom(code, currentUser);
    };

    const handleCreate = () => {
        if (!currentUser) {
            setStatus(t.notLoggedIn);
            return;
        }
        const code = normalizeCode(roomCode) || createRoomCode();
        clearPendingTimer();
        setBusy(true);
        setIsHost(true);
        setRoomCode(code);
        setJoinInput(code);
        setStatus(`${t.connecting} ${code}`);
        setParticipants([currentUser]);
        pendingTimeoutRef.current = window.setTimeout(() => {
            setBusy(false);
            setStatus(`${t.socketError}: ${getWsUrl()}`);
        }, 15000);
        hostRoom(code, currentUser);
    };

    const handleBack = () => {
        close();
        setScreen('menu');
    };

    const handleSaveServer = () => {
        setWsUrl(serverUrl);
        close();
        setStatus(t.serverSaved);
    };

    const handleCopyRoomId = async () => {
        if (!hostedCode) return;
        try {
            await navigator.clipboard.writeText(hostedCode);
            setStatus(t.copied);
        } catch {
            setStatus(hostedCode);
        }
    };

    const handleCopyInvite = async () => {
        if (!hostedCode) return;
        const invite = `${getWsUrl()}#${hostedCode}`;
        try {
            await navigator.clipboard.writeText(invite);
            setStatus(t.inviteCopied);
        } catch {
            setStatus(invite);
        }
    };

    const handleAuthSubmit = async () => {
        if (!authName.trim() || !authPass.trim()) {
            setStatus(t.notLoggedIn);
            return;
        }
        const res = authMode === 'login'
            ? await login(authName, authPass)
            : await register(authName, authPass);
        if (!res.ok) {
            setStatus(res.message || t.notLoggedIn);
            return;
        }
        const user = getCurrentUser();
        setCurrentUser(user);
        setAuthName('');
        setAuthPass('');
        setStatus(`${t.loginOk}: ${user}`);
    };

    const handleLogout = () => {
        logout();
        setCurrentUser(null);
        setParticipants([]);
        setStatus(t.notLoggedIn);
    };

    return (
        <div className="relative w-full h-screen overflow-hidden bg-[#07090f] flex items-center justify-center p-4 md:p-8">
            <div className="pointer-events-none absolute inset-0">
                <div className="absolute -top-20 -left-20 h-72 w-72 rounded-full bg-cyan-500/15 blur-[90px]" />
                <div className="absolute top-1/3 -right-24 h-80 w-80 rounded-full bg-red-500/20 blur-[110px]" />
                <div className="absolute inset-0 opacity-[0.12] [background-image:linear-gradient(rgba(255,255,255,0.28)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.2)_1px,transparent_1px)] [background-size:42px_42px]" />
            </div>
            <div className="max-w-md w-full space-y-8">
                <div className="flex items-center space-x-4">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={handleBack}
                        className="text-white hover:bg-white/10"
                    >
                        <ArrowLeft className="w-6 h-6" />
                    </Button>
                    <h1 className="text-3xl font-bold text-white">{t.title}</h1>
                </div>

                <Card className="relative p-7 md:p-8 bg-black/45 border-zinc-700/80 backdrop-blur-md space-y-6 shadow-[0_30px_80px_rgba(0,0,0,0.45)]">
                    <div className="space-y-3 rounded-lg border border-zinc-700 bg-zinc-950/55 p-3">
                        <p className="text-xs uppercase tracking-[0.16em] text-zinc-400">{t.account}</p>
                        {currentUser ? (
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-sm text-cyan-200">{currentUser}</p>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="border-zinc-700 text-white bg-zinc-900/70 hover:bg-zinc-800"
                                    onClick={handleLogout}
                                >
                                    {t.logout}
                                </Button>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <div className="flex gap-2">
                                    <Button
                                        size="sm"
                                        className={`flex-1 ${authMode === 'login' ? 'bg-red-600 hover:bg-red-700' : 'bg-zinc-800 hover:bg-zinc-700'} text-white`}
                                        onClick={() => setAuthMode('login')}
                                    >
                                        {t.login}
                                    </Button>
                                    <Button
                                        size="sm"
                                        className={`flex-1 ${authMode === 'register' ? 'bg-red-600 hover:bg-red-700' : 'bg-zinc-800 hover:bg-zinc-700'} text-white`}
                                        onClick={() => setAuthMode('register')}
                                    >
                                        {t.register}
                                    </Button>
                                </div>
                                <Input
                                    placeholder={t.username}
                                    value={authName}
                                    onChange={(e) => setAuthName(e.target.value)}
                                    className="bg-zinc-950 border-zinc-700 text-white"
                                />
                                <Input
                                    type="password"
                                    placeholder={t.password}
                                    value={authPass}
                                    onChange={(e) => setAuthPass(e.target.value)}
                                    className="bg-zinc-950 border-zinc-700 text-white"
                                />
                                <Button
                                    className="w-full bg-gradient-to-r from-red-600 to-rose-500 hover:from-red-500 hover:to-rose-400 text-white"
                                    onClick={handleAuthSubmit}
                                >
                                    {authMode === 'login' ? t.login : t.register}
                                </Button>
                            </div>
                        )}
                    </div>

                    <div className="space-y-2">
                        <p className="text-xs uppercase tracking-[0.2em] text-zinc-400">{t.serverLabel}</p>
                        <div className="flex gap-2">
                            <Input
                                value={serverUrl}
                                onChange={(e) => setServerUrlState(e.target.value)}
                                className="bg-zinc-950/85 border-zinc-700 text-white"
                            />
                            <Button
                                variant="outline"
                                className="border-zinc-700 text-white bg-zinc-900/70 hover:bg-zinc-800"
                                onClick={handleSaveServer}
                                disabled={busy}
                            >
                                {t.saveServer}
                            </Button>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                            <Wifi className="w-5 h-5" />
                            {t.joinLobby}
                        </h2>
                        <div className="flex gap-2">
                            <Input
                                placeholder={t.enterRoomCode}
                                value={joinInput}
                                onChange={(e) => setJoinInput(e.target.value)}
                                className="bg-zinc-950 border-zinc-700 text-white"
                            />
                            <Button
                                className="bg-gradient-to-r from-red-600 to-rose-500 hover:from-red-500 hover:to-rose-400 text-white border-none"
                                onClick={handleJoin}
                                disabled={busy || !currentUser}
                            >
                                {t.join}
                            </Button>
                        </div>
                    </div>

                    <div className="relative">
                        <div className="absolute inset-0 flex items-center">
                            <span className="w-full border-t border-zinc-700" />
                        </div>
                        <div className="relative flex justify-center text-xs uppercase">
                            <span className="bg-zinc-900 px-2 text-zinc-500">{t.or}</span>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                            <Users className="w-5 h-5" />
                            {t.createParty}
                        </h2>
                        <Button
                            className="w-full bg-zinc-900/80 hover:bg-zinc-800 text-white border border-zinc-600"
                            onClick={handleCreate}
                            disabled={busy || !currentUser}
                        >
                            {t.createNewLobby}
                        </Button>
                    </div>
                    {hostedCode && (
                        <div className="space-y-3 rounded-lg border border-cyan-400/40 bg-cyan-500/10 p-4">
                            <p className="text-xs uppercase tracking-[0.16em] text-cyan-200">{t.roomCard}</p>
                            <p className="text-2xl font-bold tracking-[0.28em] text-white">{hostedCode}</p>
                            <div className="flex gap-2">
                                <Button
                                    variant="outline"
                                    className="flex-1 border-cyan-300/40 text-cyan-100 bg-cyan-500/10 hover:bg-cyan-500/20"
                                    onClick={handleCopyRoomId}
                                >
                                    {t.copyId}
                                </Button>
                                <Button
                                    variant="outline"
                                    className="flex-1 border-cyan-300/40 text-cyan-100 bg-cyan-500/10 hover:bg-cyan-500/20"
                                    onClick={handleCopyInvite}
                                >
                                    {t.copyInvite}
                                </Button>
                                <Button
                                    className="flex-1 bg-gradient-to-r from-red-600 to-rose-500 hover:from-red-500 hover:to-rose-400 text-white"
                                    onClick={() => setScreen('game')}
                                    disabled={!currentUser}
                                >
                                    {t.startMatch}
                                </Button>
                            </div>
                            <div className="space-y-2">
                                <p className="text-xs uppercase tracking-[0.14em] text-zinc-300">{t.members}</p>
                                <div className="space-y-1">
                                    {participants.map((name) => (
                                        <p key={name} className="text-sm text-white">{name}</p>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                    {status && <p className="text-sm text-cyan-200">{status}</p>}
                </Card>
            </div>
        </div>
    );
};
