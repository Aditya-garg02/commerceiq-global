import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Dashboard } from '@/lib/api'
import { money, count, words } from '@/lib/format'

type Product = Dashboard['products'][number]
const commonColumns: ColumnDef<Product>[] = [
  {
    accessorKey: 'id',
    header: 'Product ID',
  },
  { accessorKey: 'category', header: 'Category', cell: ({ row }) => words(row.original.category) },
  { accessorKey: 'units', header: 'Units', cell: ({ row }) => count(row.original.units) },
]

export function ProductTable({
  products,
  currency,
  onFilter,
}: {
  products: Product[]
  currency: string
  onFilter: (id: string) => void
}) {
  const [sorting, setSorting] = useState<SortingState>([{ id: 'sales', desc: true }])
  const columns = useMemo<ColumnDef<Product>[]>(
    () => [
      ...commonColumns,
      {
        accessorKey: 'sales',
        header: 'Sales (' + currency + ')',
        cell: ({ row }) => money(row.original.sales, currency),
      },
    ],
    [currency],
  )
  const table = useReactTable({
    data: products,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 5 } },
  })
  return (
    <section className="panel table-panel" id="dashboard-products">
      <header className="panel-header">
        <div>
          <h2>Top-selling products</h2>
          <p>Up to 15 products ranked by delivered sales</p>
        </div>
      </header>
      {products.length ? (
        <>
          <div className="table-overflow">
            <table>
              <thead>
                {table.getHeaderGroups().map((group) => (
                  <tr key={group.id}>
                    {group.headers.map((header) => {
                      const sorted = header.column.getIsSorted()
                      const Icon =
                        sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ArrowUpDown
                      return (
                        <th
                          scope="col"
                          key={header.id}
                          aria-sort={
                            sorted === 'asc'
                              ? 'ascending'
                              : sorted === 'desc'
                                ? 'descending'
                                : undefined
                          }
                        >
                          <button type="button" onClick={header.column.getToggleSortingHandler()}>
                            {flexRender(header.column.columnDef.header, header.getContext())}
                            <Icon size={13} />
                          </button>
                        </th>
                      )
                    })}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => (
                  <tr key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id}>
                        {cell.column.id === 'id' ? (
                          <button
                            type="button"
                            className="text-link product-filter"
                            title={row.original.id}
                            aria-label={'Filter by product ' + row.original.id}
                            onClick={() => onFilter(row.original.id)}
                          >
                            <code>{row.original.id.slice(0, 12)}…</code>
                          </button>
                        ) : (
                          flexRender(cell.column.columnDef.cell, cell.getContext())
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-pager">
            <span>
              Page {table.getState().pagination.pageIndex + 1} of {table.getPageCount()}
            </span>
            <div>
              <Button
                size="small"
                disabled={!table.getCanPreviousPage()}
                onClick={() => table.previousPage()}
              >
                Previous
              </Button>
              <Button
                size="small"
                disabled={!table.getCanNextPage()}
                onClick={() => table.nextPage()}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      ) : (
        <p className="table-empty subtle">No products in this selection.</p>
      )}
    </section>
  )
}
