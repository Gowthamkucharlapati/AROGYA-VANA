export function CategoryRowSkeleton({ count = 6 }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
        gap: '14px'
      }}
      aria-busy="true"
      aria-label="Loading categories"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          style={{
            background: '#ffffff',
            border: '1px solid #e5ece3',
            borderRadius: '16px',
            padding: '12px'
          }}
        >
          <div
            className="av-skeleton"
            style={{ width: '100%', aspectRatio: '1 / 1', marginBottom: '10px' }}
          />
          <div
            className="av-skeleton"
            style={{ width: '78%', height: '14px', margin: '0 auto' }}
          />
        </div>
      ))}
    </div>
  )
}

export function ProductGridSkeleton({ count = 8 }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))',
        gap: '16px'
      }}
      aria-busy="true"
      aria-label="Loading products"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          style={{
            background: '#ffffff',
            border: '1px solid #e5ece3',
            borderRadius: '16px',
            overflow: 'hidden'
          }}
        >
          <div
            className="av-skeleton"
            style={{ width: '100%', aspectRatio: '4 / 3', borderRadius: 0 }}
          />
          <div style={{ padding: '14px', display: 'grid', gap: '9px' }}>
            <div className="av-skeleton" style={{ width: '42%', height: '11px' }} />
            <div className="av-skeleton" style={{ width: '88%', height: '16px' }} />
            <div className="av-skeleton" style={{ width: '60%', height: '12px' }} />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: '6px'
              }}
            >
              <div className="av-skeleton" style={{ width: '56px', height: '20px' }} />
              <div className="av-skeleton" style={{ width: '82px', height: '34px' }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export function OrderListSkeleton({ count = 3 }) {
  return (
    <div
      style={{ display: 'grid', gap: '16px' }}
      aria-busy="true"
      aria-label="Loading orders"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          style={{
            background: '#ffffff',
            border: '1px solid #e5ece3',
            borderRadius: '18px',
            padding: '20px',
            display: 'grid',
            gap: '14px'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
            <div className="av-skeleton" style={{ width: '180px', height: '18px' }} />
            <div className="av-skeleton" style={{ width: '110px', height: '26px', borderRadius: '999px' }} />
          </div>
          <div className="av-skeleton" style={{ width: '100%', height: '56px' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
            <div className="av-skeleton" style={{ width: '130px', height: '16px' }} />
            <div className="av-skeleton" style={{ width: '120px', height: '36px' }} />
          </div>
        </div>
      ))}
    </div>
  )
}
