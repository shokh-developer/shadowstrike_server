import React from 'react';
import { useGameStore } from '@/stores/gameStore';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ArrowLeft } from 'lucide-react';

const maps = [
    { id: 'arena', name: 'Training Arena', description: 'Close quarters combat simulation' },
    { id: 'city', name: 'Urban District', description: 'Large scale urban warfare' },
    { id: 'desert', name: 'Desert Outpost', description: 'Long range tactical engagement' },
];

export const MapSelection = () => {
    const { setScreen, setSelectedMap, selectedMap } = useGameStore();

    return (
        <div className="relative w-full h-screen overflow-hidden bg-[#07090f] flex items-center justify-center p-4 md:p-8">
            <div className="pointer-events-none absolute inset-0">
                <div className="absolute -top-20 -left-20 h-72 w-72 rounded-full bg-cyan-500/15 blur-[90px]" />
                <div className="absolute top-1/3 -right-24 h-80 w-80 rounded-full bg-red-500/15 blur-[110px]" />
                <div className="absolute inset-0 opacity-[0.1] [background-image:linear-gradient(rgba(255,255,255,0.24)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.18)_1px,transparent_1px)] [background-size:42px_42px]" />
            </div>
            <div className="max-w-4xl w-full space-y-8 relative z-10">
                <div className="flex items-center space-x-4">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setScreen('menu')}
                        className="text-white hover:bg-white/10"
                    >
                        <ArrowLeft className="w-6 h-6" />
                    </Button>
                    <h1 className="text-3xl font-bold text-white">Select Operation</h1>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {maps.map((map) => (
                        <Card
                            key={map.id}
                            className={`p-6 cursor-pointer transition-all hover:-translate-y-1 border bg-black/45 backdrop-blur-md ${selectedMap === map.id ? 'border-cyan-400 shadow-[0_0_0_1px_rgba(34,211,238,0.35),0_20px_50px_rgba(8,145,178,0.2)]' : 'border-zinc-700 hover:border-zinc-500'
                                }`}
                            onClick={() => setSelectedMap(map.id)}
                        >
                            <div className="aspect-video mb-4 rounded flex items-center justify-center bg-[radial-gradient(circle_at_25%_20%,rgba(34,211,238,0.2),transparent_45%),radial-gradient(circle_at_80%_80%,rgba(239,68,68,0.24),transparent_45%),#131722] border border-zinc-700/70">
                                <span className="text-zinc-300 text-sm uppercase tracking-[0.14em]">Map Preview</span>
                            </div>
                            <h3 className="text-xl font-bold text-white mb-2">{map.name}</h3>
                            <p className="text-zinc-400 text-sm">{map.description}</p>
                        </Card>
                    ))}
                </div>

                <div className="flex justify-end">
                    <Button
                        className="w-56 h-12 bg-gradient-to-r from-red-600 to-rose-500 hover:from-red-500 hover:to-rose-400 text-white"
                        onClick={() => setScreen('game')}
                    >
                        DEPLOY TO {maps.find(m => m.id === selectedMap)?.name.toUpperCase()}
                    </Button>
                </div>
            </div>
        </div>
    );
};
