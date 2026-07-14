import { UseFormRegister, UseFormSetValue, UseFormWatch, FieldErrors } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SlidersHorizontal, Zap } from "lucide-react";

interface TradingFormFields {
  enableTrading: boolean;
  tradeMultiplier: number;
  debounceMs: number;
}

interface TradingParametersCardProps {
  register: UseFormRegister<TradingFormFields>;
  watch: UseFormWatch<TradingFormFields>;
  setValue: UseFormSetValue<TradingFormFields>;
  errors: FieldErrors<TradingFormFields>;
}

export function TradingParametersCard({ register, watch, setValue, errors }: TradingParametersCardProps) {
  const enableTrading = watch("enableTrading");

  return (
    <section className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
          <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
        </div>
        <div>
          <h3 className="text-base font-semibold tracking-tight">Trading Parameters</h3>
          <p className="text-xs text-muted-foreground">Configure trading behavior and execution</p>
        </div>
      </div>

      <div className="ml-12 space-y-5">
        <div className="inline-flex items-center gap-1.5 rounded-md bg-success/10 px-2.5 py-1 text-[11px] font-medium text-success">
          <Zap className="h-3 w-3" />
          Hot config — changes take effect immediately
        </div>

        <div className="flex items-center justify-between rounded-lg border border-border/50 bg-card/50 p-4">
          <div className="space-y-0.5">
            <Label htmlFor="enableTrading" className="text-sm font-medium">
              Enable Trading
            </Label>
            <p className="text-xs text-muted-foreground">
              Toggle to enable or disable trade execution
            </p>
          </div>
          <Switch
            id="enableTrading"
            checked={enableTrading}
            onCheckedChange={(checked) => setValue("enableTrading", checked)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="tradeMultiplier" className="text-xs text-muted-foreground">
              Trade Multiplier
            </Label>
            <Input
              id="tradeMultiplier"
              type="number"
              step="0.01"
              {...register("tradeMultiplier", { valueAsNumber: true })}
              className="font-mono"
            />
            <p className="text-[11px] text-muted-foreground">
              Scale factor for copied position sizes
            </p>
            {errors.tradeMultiplier && (
              <p className="text-xs text-destructive">{errors.tradeMultiplier.message as string}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="debounceMs" className="text-xs text-muted-foreground">
              Debounce (ms)
            </Label>
            <Input
              id="debounceMs"
              type="number"
              {...register("debounceMs", { valueAsNumber: true })}
              className="font-mono"
            />
            <p className="text-[11px] text-muted-foreground">
              Wait time to aggregate fills before executing
            </p>
            {errors.debounceMs && (
              <p className="text-xs text-destructive">{errors.debounceMs.message as string}</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
