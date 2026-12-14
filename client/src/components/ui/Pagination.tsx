import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Pagination as PaginationData } from '../../types/api';
import { Button } from './Button';

export function Pagination({ data, onPage }: { data: PaginationData; onPage: (page: number) => void }) {
  const from = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const to = Math.min(data.total, data.page * data.pageSize);
  return (
    <div className="pagination">
      <span>
        {from}–{to} of {data.total}
      </span>
      <div className="row" style={{ gap: 6 }}>
        <Button size="sm" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)} icon={<ChevronLeft size={16} />} aria-label="Previous page" />
        <span>
          Page {data.page} / {data.totalPages}
        </span>
        <Button size="sm" disabled={data.page >= data.totalPages} onClick={() => onPage(data.page + 1)} icon={<ChevronRight size={16} />} aria-label="Next page" />
      </div>
    </div>
  );
}
