"use client";

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatSize } from "@/lib/formatters";
import { getPnlClass } from "@/lib/badge-styles";

interface RebalancePreview {
  symbol: string;
  currentSize: number;
  targetSize: number;
  sizeDifference: number;
  action: string;
}

interface RebalanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: RebalancePreview[] | null;
  onConfirm: () => void;
  isLoading: boolean;
}

export function RebalanceDialog({
  open,
  onOpenChange,
  preview,
  onConfirm,
  isLoading,
}: RebalanceDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Rebalance Preview</DialogTitle>
          <DialogDescription>
            Review the changes that will be made to rebalance your positions.
          </DialogDescription>
        </DialogHeader>
        {preview && (
          <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Symbol</TableHead>
                <TableHead>Current Size</TableHead>
                <TableHead>Target Size</TableHead>
                <TableHead>Change</TableHead>
                <TableHead>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.map((item) => (
                <TableRow key={item.symbol}>
                  <TableCell className="font-medium">{item.symbol}</TableCell>
                  <TableCell className="font-mono tabular-nums">{formatSize(item.currentSize)}</TableCell>
                  <TableCell className="font-mono tabular-nums">{formatSize(item.targetSize)}</TableCell>
                  <TableCell className={`font-mono tabular-nums ${getPnlClass(item.sizeDifference)}`}>
                    {item.sizeDifference >= 0 ? "+" : ""}
                    {formatSize(item.sizeDifference)}
                  </TableCell>
                  <TableCell>{item.action}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={onConfirm} disabled={isLoading}>
            {isLoading && <Loader2 className="animate-spin" />}
            Confirm Rebalance
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
