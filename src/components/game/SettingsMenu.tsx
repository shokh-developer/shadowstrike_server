import React from 'react';
import { useGameStore } from '@/stores/gameStore';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowLeft } from 'lucide-react';

export const SettingsMenu = () => {
    const { setScreen, settings, updateSettings } = useGameStore();
    const isUz = settings.language === 'uz';
    const t = {
        title: isUz ? "Sozlamalar" : "Settings",
        controls: isUz ? "Boshqaruv" : "Controls",
        mouseSensitivity: isUz ? "Sichqoncha sezgirligi" : "Mouse Sensitivity",
        invertY: isUz ? "Y o'qini teskari qilish" : "Invert Y Axis",
        audio: isUz ? "Ovoz" : "Audio",
        masterVolume: isUz ? "Asosiy ovoz balandligi" : "Master Volume",
        language: isUz ? "Til" : "Language",
        interfaceLanguage: isUz ? "Interfeys tili" : "Interface Language",
        selectLanguage: isUz ? "Tilni tanlang" : "Select language",
        character: isUz ? "Personaj" : "Character",
        selectCharacter: isUz ? "Personajni tanlang" : "Select character",
    };

    return (
        <div className="relative w-full h-screen overflow-hidden bg-[#07090f] flex items-center justify-center p-4 md:p-8">
            <div className="pointer-events-none absolute inset-0">
                <div className="absolute -top-20 -left-20 h-72 w-72 rounded-full bg-cyan-500/15 blur-[90px]" />
                <div className="absolute top-1/4 -right-24 h-80 w-80 rounded-full bg-red-500/15 blur-[110px]" />
                <div className="absolute inset-0 opacity-[0.1] [background-image:linear-gradient(rgba(255,255,255,0.24)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.18)_1px,transparent_1px)] [background-size:42px_42px]" />
            </div>
            <div className="max-w-2xl w-full space-y-8 relative z-10">
                <div className="flex items-center space-x-4">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setScreen('menu')}
                        className="text-white hover:bg-white/10"
                    >
                        <ArrowLeft className="w-6 h-6" />
                    </Button>
                    <h1 className="text-3xl font-bold text-white">{t.title}</h1>
                </div>

                <Card className="p-8 bg-black/45 border-zinc-700/80 backdrop-blur-md space-y-8 shadow-[0_30px_80px_rgba(0,0,0,0.45)]">
                    <div className="space-y-4">
                        <h2 className="text-xl font-semibold text-white">{t.controls}</h2>

                        <div className="space-y-2">
                            <div className="flex justify-between text-zinc-400">
                                <Label>{t.mouseSensitivity}</Label>
                                <span>{settings.mouseSensitivity.toFixed(1)}</span>
                            </div>
                            <Slider
                                value={[settings.mouseSensitivity]}
                                min={0.1}
                                max={2.0}
                                step={0.1}
                                onValueChange={([val]) => updateSettings({ mouseSensitivity: val })}
                                className="py-4"
                            />
                        </div>

                        <div className="flex items-center justify-between">
                            <Label className="text-zinc-400">{t.invertY}</Label>
                            <Switch
                                checked={settings.invertY}
                                onCheckedChange={(val) => updateSettings({ invertY: val })}
                            />
                        </div>
                    </div>

                    <div className="space-y-4">
                        <h2 className="text-xl font-semibold text-white">{t.audio}</h2>

                        <div className="space-y-2">
                            <div className="flex justify-between text-zinc-400">
                                <Label>{t.masterVolume}</Label>
                                <span>{Math.round(settings.soundVolume * 100)}%</span>
                            </div>
                            <Slider
                                value={[settings.soundVolume]}
                                min={0}
                                max={1}
                                step={0.05}
                                onValueChange={([val]) => updateSettings({ soundVolume: val })}
                                className="py-4"
                            />
                        </div>
                    </div>

                    <div className="space-y-4">
                        <h2 className="text-xl font-semibold text-white">{t.language}</h2>
                        <div className="space-y-2">
                            <Label className="text-zinc-400">{t.interfaceLanguage}</Label>
                            <Select
                                value={settings.language}
                                onValueChange={(val: 'en' | 'uz') => updateSettings({ language: val })}
                            >
                                <SelectTrigger className="bg-zinc-900 border-zinc-700 text-white">
                                    <SelectValue placeholder={t.selectLanguage} />
                                </SelectTrigger>
                                <SelectContent className="bg-zinc-900 border-zinc-700 text-white">
                                    <SelectItem value="en">English</SelectItem>
                                    <SelectItem value="uz">O'zbek</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <h2 className="text-xl font-semibold text-white">{t.character}</h2>
                        <div className="space-y-2">
                            <Label className="text-zinc-400">{t.selectCharacter}</Label>
                            <Select
                                value={settings.selectedCharacter}
                                onValueChange={(val: 'gojo' | 'itadori' | 'geto' | 'nobara') => updateSettings({ selectedCharacter: val })}
                            >
                                <SelectTrigger className="bg-zinc-900 border-zinc-700 text-white">
                                    <SelectValue placeholder={t.selectCharacter} />
                                </SelectTrigger>
                                <SelectContent className="bg-zinc-900 border-zinc-700 text-white">
                                    <SelectItem value="gojo">Gojo</SelectItem>
                                    <SelectItem value="itadori">Itadori</SelectItem>
                                    <SelectItem value="geto">Geto</SelectItem>
                                    <SelectItem value="nobara">Nobara</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                </Card>
            </div>
        </div>
    );
};
