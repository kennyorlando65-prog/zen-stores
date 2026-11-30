import { Link } from 'react-router-dom';
import { naira, kg, laneLabel } from '../lib/pricing';

export default function ProductCard({ product }) {
  const img = product.images?.[0];
  const soldOut = product.quantity <= 0 || product.status === 'sold_out';

  return (
    <Link
      to={`/product/${product.id}`}
      className="group flex flex-col overflow-hidden rounded-xl2 border border-line bg-white transition-shadow hover:shadow-lift"
    >
      <div className="relative aspect-square overflow-hidden bg-sand">
        {img ? (
          <img
            src={img}
            alt={product.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-[11px] uppercase tracking-widest text-muted">
            No photo
          </div>
        )}

        {soldOut && (
          <span className="absolute left-2.5 top-2.5 rounded-full bg-ink/85 px-2.5 py-1 text-[10.5px] font-semibold text-white">
            Sold out this cycle
          </span>
        )}
        {!soldOut && product.ship_type === 'sea' && (
          <span className="absolute left-2.5 top-2.5 rounded-full bg-white/95 px-2.5 py-1 text-[10.5px] font-semibold text-ink2">
            Sea only
          </span>
        )}
        {!soldOut && product.ship_type === 'sea_cbm' && (
          <span className="absolute left-2.5 top-2.5 rounded-full bg-white/95 px-2.5 py-1 text-[10.5px] font-semibold text-ink2">
            Sea \u00b7 by CBM
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        <p className="line-clamp-2 text-[13.5px] font-medium leading-snug">{product.title}</p>
        <p className="text-[11.5px] text-muted">
          {product.ship_type === 'sea_cbm'
            ? `${Number(product.cbm || 0)} CBM`
            : kg(product.weight_kg)}{' '}
          \u00b7 {laneLabel(product.ship_type, product.origin, product.destination)}
        </p>
        <div className="mt-auto flex items-end justify-between pt-1.5">
          <p className="tnum text-[15px] font-semibold">{naira(product.item_price)}</p>
          <span className="text-[11px] text-muted">+ shipping</span>
        </div>
      </div>
    </Link>
  );
}
