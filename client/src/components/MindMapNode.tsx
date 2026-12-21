import React, { memo } from 'react';
import { Handle, Position } from 'reactflow';
import { BrainCircuit, Lightbulb, Target, Zap, Smile, Heart, Star, Activity, Rocket, Anchor, BookOpen, Coffee, Code, Layers, Users } from './Icons';

// Cores vibrantes ADHD Friendly
const COLORS = [
    { bg: 'bg-blue-500', border: 'border-blue-600', shadow: 'shadow-blue-200', text: 'text-white' },
    { bg: 'bg-emerald-500', border: 'border-emerald-600', shadow: 'shadow-emerald-200', text: 'text-white' },
    { bg: 'bg-amber-500', border: 'border-amber-600', shadow: 'shadow-amber-200', text: 'text-white' },
    { bg: 'bg-violet-500', border: 'border-violet-600', shadow: 'shadow-violet-200', text: 'text-white' },
    { bg: 'bg-rose-500', border: 'border-rose-600', shadow: 'shadow-rose-200', text: 'text-white' },
    { bg: 'bg-cyan-500', border: 'border-cyan-600', shadow: 'shadow-cyan-200', text: 'text-white' },
];

const ICONS = [Lightbulb, Target, Zap, Smile, Heart, Star, Activity, Rocket, Anchor, BookOpen, Coffee, Code, Layers, Users];

// Função determinística para escolher cor baseada no ID ou Label
const getColor = (id: string, level: number) => {
    if (level === 0) return { bg: 'bg-indigo-600', border: 'border-indigo-800', shadow: 'shadow-indigo-300', text: 'text-white', scale: 'scale-125' };

    const sum = id.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return COLORS[sum % COLORS.length];
};

// Função determinística para ícone
const getIcon = (label: string) => {
    const sum = label.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    return ICONS[sum % ICONS.length];
};

export const MindMapNode = memo(({ data, id }: any) => {
    const { label, level = 1, vertical } = data;
    const color = getColor(id + label, level);
    const Icon = getIcon(label);

    const isRoot = level === 0;

    return (
        <div className="group relative w-[164px]">
            {/* Handles invisíveis para conexão */}
            <Handle type="target" position={vertical ? Position.Top : Position.Left} className="w-1 h-1 !bg-transparent !border-0" />
            <Handle type="source" position={vertical ? Position.Bottom : Position.Right} className="w-1 h-1 !bg-transparent !border-0" />

            <div
                className={`
          relative flex min-h-[76px] items-center gap-2 rounded-2xl border-b-4 px-2 py-2 cursor-grab
          ${color.bg} ${color.border} ${color.text} ${isRoot ? 'shadow-lg' : 'shadow-sm'}
          ${color.shadow}
        `}
            >
                {/* Brilho/Reflexo */}
                <div className="absolute top-1 left-4 right-4 h-1/2 bg-white/20 rounded-full blur-[2px]" />

                {/* Ícone */}
                <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/20">
                    <Icon className="h-4 w-4" />
                </div>

                {/* Texto */}
                <span className="min-w-0 text-sm font-semibold leading-snug [overflow-wrap:anywhere]">
                    {label}
                </span>
            </div>
        </div>
    );
});
