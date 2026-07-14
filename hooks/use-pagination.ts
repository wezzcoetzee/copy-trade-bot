"use client";

import { useMemo, useState } from "react";

interface UsePaginationOptions {
  itemsPerPage?: number;
}

interface UsePaginationResult<T> {
  currentPage: number;
  totalPages: number;
  paginatedItems: T[];
  setCurrentPage: (page: number) => void;
  goToPrevious: () => void;
  goToNext: () => void;
  isFirstPage: boolean;
  isLastPage: boolean;
}

export function usePagination<T>(
  items: T[],
  { itemsPerPage = 20 }: UsePaginationOptions = {}
): UsePaginationResult<T> {
  const [currentPage, setCurrentPage] = useState(1);

  const totalPages = Math.ceil(items.length / itemsPerPage);

  const paginatedItems = useMemo(
    () =>
      items.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
      ),
    [items, currentPage, itemsPerPage]
  );

  const goToPrevious = () => setCurrentPage((p) => Math.max(1, p - 1));
  const goToNext = () => setCurrentPage((p) => Math.min(totalPages, p + 1));

  return {
    currentPage,
    totalPages,
    paginatedItems,
    setCurrentPage,
    goToPrevious,
    goToNext,
    isFirstPage: currentPage === 1,
    isLastPage: currentPage === totalPages,
  };
}
