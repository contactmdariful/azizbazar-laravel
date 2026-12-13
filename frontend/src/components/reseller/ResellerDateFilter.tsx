import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export type DateFilterValue = { range: string; from: string; to: string };

const ResellerDateFilter = ({ value, onChange }: { value: DateFilterValue; onChange: (next: DateFilterValue) => void }) => (
  <div className="flex flex-wrap items-center gap-2">
    <Select value={value.range} onValueChange={(range) => onChange({ ...value, range })}>
      <SelectTrigger className="w-[150px] bg-card"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="today">Today</SelectItem>
        <SelectItem value="7d">Last 7 days</SelectItem>
        <SelectItem value="30d">Last 30 days</SelectItem>
        <SelectItem value="all">All time</SelectItem>
        <SelectItem value="custom">Custom range</SelectItem>
      </SelectContent>
    </Select>
    {value.range === 'custom' && (
      <>
        <Input aria-label="Start date" type="date" className="w-auto bg-card" value={value.from} onChange={(event) => onChange({ ...value, from: event.target.value })} />
        <Input aria-label="End date" type="date" className="w-auto bg-card" value={value.to} onChange={(event) => onChange({ ...value, to: event.target.value })} />
      </>
    )}
  </div>
);

export default ResellerDateFilter;
