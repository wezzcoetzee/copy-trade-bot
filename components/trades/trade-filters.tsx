import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface TradeFiltersProps {
  symbolFilter: string;
  onSymbolChange: (value: string) => void;
  fromDate: string;
  onFromDateChange: (value: string) => void;
  toDate: string;
  onToDateChange: (value: string) => void;
  sideFilter: string;
  onSideChange: (value: string) => void;
  actionFilter: string;
  onActionChange: (value: string) => void;
}

export function TradeFilters({
  symbolFilter,
  onSymbolChange,
  fromDate,
  onFromDateChange,
  toDate,
  onToDateChange,
  sideFilter,
  onSideChange,
  actionFilter,
  onActionChange,
}: TradeFiltersProps) {
  return (
    <div className="grid grid-cols-2 gap-3 mt-4 sm:flex sm:flex-wrap sm:gap-4">
      <div className="col-span-2 sm:col-span-1">
        <Label htmlFor="filter-symbol" className="sr-only">Filter by symbol</Label>
        <Input
          id="filter-symbol"
          placeholder="Filter by symbol..."
          value={symbolFilter}
          onChange={(e) => onSymbolChange(e.target.value)}
          className="sm:max-w-xs"
        />
      </div>
      <div>
        <Label htmlFor="filter-from" className="sr-only">From date</Label>
        <Input
          id="filter-from"
          type="date"
          value={fromDate}
          onChange={(e) => onFromDateChange(e.target.value)}
          className="sm:w-[160px]"
          aria-label="From date"
        />
      </div>
      <div>
        <Label htmlFor="filter-to" className="sr-only">To date</Label>
        <Input
          id="filter-to"
          type="date"
          value={toDate}
          onChange={(e) => onToDateChange(e.target.value)}
          className="sm:w-[160px]"
          aria-label="To date"
        />
      </div>
      <Select value={sideFilter} onValueChange={onSideChange}>
        <SelectTrigger className="sm:w-[140px]" aria-label="Filter by side">
          <SelectValue placeholder="Side" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Sides</SelectItem>
          <SelectItem value="long">Long</SelectItem>
          <SelectItem value="short">Short</SelectItem>
        </SelectContent>
      </Select>
      <Select value={actionFilter} onValueChange={onActionChange}>
        <SelectTrigger className="sm:w-[140px]" aria-label="Filter by action">
          <SelectValue placeholder="Action" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Actions</SelectItem>
          <SelectItem value="open">Open</SelectItem>
          <SelectItem value="close">Close</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
