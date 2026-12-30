import { ShieldCheck } from 'lucide-react';
import {
  RULE_METADATA,
  TRANSFORM_MODES,
  type ProtectionRuleKey,
  type ProtectionRules,
  type TransformMode,
} from '../conversion/types';
import { Button } from './ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Switch } from './ui/switch';

interface ConversionRulesProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rules: ProtectionRules;
  mode: TransformMode;
  onToggleRule: (key: ProtectionRuleKey) => void;
  onEnableAll: () => void;
  onDisableAll: () => void;
  onModeChange: (mode: TransformMode) => void;
}

export function ConversionRules({
  open,
  onOpenChange,
  rules,
  mode,
  onToggleRule,
  onEnableAll,
  onDisableAll,
  onModeChange,
}: ConversionRulesProps) {
  const enabledCount = Object.values(rules).filter(Boolean).length;
  const totalCount = RULE_METADATA.length;

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange} modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-full gap-1.5 rounded-none border-0 bg-transparent px-2 text-xs text-zinc-200 shadow-none hover:bg-zinc-800/80 hover:text-zinc-100 data-[state=open]:bg-zinc-800 focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0"
          aria-label={`Conversion Rules (${enabledCount} of ${totalCount} active)`}
        >
          <ShieldCheck className="h-3.5 w-3.5 text-lime-400" />
          <span>Rules</span>
          <span className="text-[11px] font-normal text-zinc-400 tabular-nums">
            {enabledCount}/{totalCount}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-[340px] max-w-[calc(100vw-2rem)] p-2.5"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <div className="mb-2">
          <DropdownMenuLabel className="px-1 py-0.5 text-[11px] font-semibold text-muted-foreground">
            Transform mode
          </DropdownMenuLabel>
          <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-none bg-zinc-950 p-1 border border-zinc-800">
            {TRANSFORM_MODES.map((item) => {
              const active = item.value === mode;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => onModeChange(item.value)}
                  className={`flex items-center justify-between rounded-none px-2 py-1.5 text-left text-xs transition-colors duration-150 cursor-pointer ${
                    active
                      ? 'bg-lime-400/15 text-lime-300 font-medium border border-lime-400/30'
                      : 'text-zinc-400 border border-transparent hover:bg-zinc-800/80 hover:text-zinc-100'
                  }`}
                >
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <DropdownMenuSeparator className="mx-0 my-2" />

        <div className="flex items-center justify-between px-1 mb-1.5">
          <DropdownMenuLabel className="p-0 text-[11px] font-semibold text-muted-foreground">
            Protection rules
          </DropdownMenuLabel>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={onEnableAll}
              className="text-lime-400 hover:text-lime-300 transition-colors duration-150 cursor-pointer whitespace-nowrap"
            >
              Enable All
            </button>
            <span className="text-zinc-700" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={onDisableAll}
              className="text-zinc-400 hover:text-zinc-100 transition-colors duration-150 cursor-pointer whitespace-nowrap"
            >
              Disable All
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-0.5">
          {RULE_METADATA.map((rule) => {
            const checked = rules[rule.key];
            const switchId = `rule-switch-${rule.key}`;
            return (
              <div
                key={rule.key}
                className="flex items-start justify-between gap-3 rounded-none px-2 py-2 transition-colors duration-150 hover:bg-zinc-800/60"
              >
                <label htmlFor={switchId} className="min-w-0 flex-1 cursor-pointer select-none">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-zinc-100">{rule.label}</span>
                    {rule.syntax && (
                      <span className="font-mono text-[10px] text-zinc-400">
                        {rule.syntax}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                    {rule.description}
                  </p>
                </label>
                <Switch
                  id={switchId}
                  checked={checked}
                  onCheckedChange={() => onToggleRule(rule.key)}
                  aria-label={`Toggle ${rule.label}`}
                  className="mt-0.5"
                />
              </div>
            );
          })}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
