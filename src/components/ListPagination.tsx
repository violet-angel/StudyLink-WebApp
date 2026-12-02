
import { useEffect, useState } from 'react';
import '../styles/ListPagination.css';

type PaginationProps = {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  label?: string;
};

export function useListPagination<T>(
  items: T[],
  pageSize: number,
  resetKeys: unknown[] = []
) {
  const [page, setPage] = useState(1);

  const totalPages = Math.max(
    1,
    Math.ceil(items.length / pageSize)
  );

  const currentPage = Math.min(page, totalPages);

  const paginatedItems = items.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  useEffect(() => {
    setPage(1);
  }, resetKeys);

  return {
    page: currentPage,
    setPage,
    paginatedItems,
    totalPages
  };
}

export default function ListPagination({
  totalItems,
  page,
  pageSize,
  onPageChange,
  label = 'records'
}: PaginationProps) {
  const totalPages = Math.max(
    1,
    Math.ceil(totalItems / pageSize)
  );

  const currentPage = Math.min(page, totalPages);

  const first = totalItems === 0
    ? 0
    : (currentPage - 1) * pageSize + 1;

  const last = Math.min(
    currentPage * pageSize,
    totalItems
  );

  return (
    <nav className="studylink-list-pagination" aria-label={`${label} pagination`}>
      <span className="pagination-count">
        Showing {first}–{last} of {totalItems} {label}
      </span>

      {totalPages > 1 && (
        <div className="pagination-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
          >
            Previous
          </button>

          <span>
            Page {currentPage} of {totalPages}
          </span>

          <button
            type="button"
            className="button button-secondary"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(currentPage + 1)}
          >
            Next
          </button>
        </div>
      )}
    </nav>
  );
}
