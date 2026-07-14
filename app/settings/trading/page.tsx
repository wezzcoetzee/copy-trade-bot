"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Save } from "lucide-react";
import { TradingParametersCard } from "@/components/settings/trading-parameters-card";
import { useSettings } from "@/hooks/use-settings";

const tradingSchema = z.object({
  enableTrading: z.boolean(),
  tradeMultiplier: z.number().min(0.01).max(100),
  debounceMs: z.number().min(0).max(60000),
});

type TradingFormData = z.infer<typeof tradingSchema>;

export default function TradingSettingsPage() {
  const { config, loading, saveConfig } = useSettings();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<TradingFormData>({
    resolver: zodResolver(tradingSchema),
    defaultValues: { enableTrading: true, tradeMultiplier: 1, debounceMs: 5000 },
  });

  useEffect(() => {
    if (config) {
      setValue("enableTrading", config.enableTrading);
      setValue("tradeMultiplier", config.tradeMultiplier);
      setValue("debounceMs", config.debounceMs);
    }
  }, [config, setValue]);

  const onSubmit = async (data: TradingFormData) => {
    await saveConfig(data);
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-lg" />
            <div className="space-y-1">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
          </div>
          <div className="ml-12 space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <Card>
        <CardContent className="p-6">
          <TradingParametersCard
            register={register}
            watch={watch}
            setValue={setValue}
            errors={errors}
          />
        </CardContent>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-4 sm:-mx-6 mt-6 border-t border-border/50 bg-background/80 px-4 sm:px-6 py-4 backdrop-blur-sm">
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            {isDirty ? "You have unsaved changes" : "All changes saved"}
          </p>
          <Button type="submit" size="sm" disabled={isSubmitting}>
            <Save className="mr-2 h-3.5 w-3.5" />
            {isSubmitting ? "Saving..." : "Save"}
          </Button>
        </div>
      </div>
    </form>
  );
}
