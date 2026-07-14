import { UseFormRegister, FieldErrors } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Wallet, AlertTriangle } from "lucide-react";

interface WalletFormFields {
  name: string;
  copyWalletAddress: string;
  privateKey?: string;
}

interface WalletConfigCardProps {
  register: UseFormRegister<WalletFormFields>;
  errors: FieldErrors<WalletFormFields>;
  botWalletAddress: string;
}

export function WalletConfigCard({ register, errors, botWalletAddress }: WalletConfigCardProps) {
  return (
    <section className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
          <Wallet className="h-4 w-4 text-muted-foreground" />
        </div>
        <div>
          <h3 className="text-base font-semibold tracking-tight">Wallet Configuration</h3>
          <p className="text-xs text-muted-foreground">Configure the wallets used for copying and trading</p>
        </div>
      </div>

      <div className="ml-12 space-y-4">
        <div className="inline-flex items-center gap-1.5 rounded-md bg-warning/10 px-2.5 py-1 text-[11px] font-medium text-warning">
          <AlertTriangle className="h-3 w-3" />
          Changing wallets requires a bot restart
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name" className="text-xs text-muted-foreground">
              Bot Name
            </Label>
            <Input
              id="name"
              {...register("name")}
              placeholder="My Bot"
              className="text-sm"
            />
            {errors.name && (
              <p className="text-xs text-destructive">{errors.name.message as string}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="copyWalletAddress" className="text-xs text-muted-foreground">
              Copy Wallet Address
            </Label>
            <Input
              id="copyWalletAddress"
              {...register("copyWalletAddress")}
              placeholder="0x..."
              className="font-mono text-sm"
            />
            {errors.copyWalletAddress && (
              <p className="text-xs text-destructive">{errors.copyWalletAddress.message as string}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="privateKey" className="text-xs text-muted-foreground">
              Private Key
            </Label>
            <Input
              id="privateKey"
              type="password"
              {...register("privateKey")}
              placeholder="Leave blank to keep current key"
              className="font-mono text-sm"
            />
            <p className="text-[11px] text-muted-foreground">
              Encrypted before storage. Only fill this to change the key.
            </p>
            {errors.privateKey && (
              <p className="text-xs text-destructive">{errors.privateKey.message as string}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="botWalletAddress" className="text-xs text-muted-foreground">
              Bot Wallet Address
            </Label>
            <Input
              id="botWalletAddress"
              value={botWalletAddress}
              readOnly
              placeholder="Derived from private key (visible when bot is running)"
              className="font-mono text-sm text-muted-foreground bg-muted"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
