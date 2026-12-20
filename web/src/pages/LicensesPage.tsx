import { KIND_LABELS, LICENSES, type LicenseKind } from '../data/licenses';
import PageFooter from '../components/PageFooter';

const ORDER: LicenseKind[] = ['runtime', 'asset', 'build'];

export default function LicensesPage() {
  return (
    <>
      <div className="page-head">
        <h1>Giấy phép bên thứ ba</h1>
        <p>
          Dự án dùng các thư viện và model mã nguồn mở dưới đây. Cảm ơn các tác
          giả đã phát hành chúng.
        </p>
      </div>

      {ORDER.map((kind) => {
        const items = LICENSES.filter((entry) => entry.kind === kind);
        if (items.length === 0) return null;

        return (
          <div className="card" key={kind}>
            <div className="card-title">{KIND_LABELS[kind]}</div>
            <div className="list">
              {items.map((entry) => (
                <div className="list-row" key={entry.name}>
                  <span className="grow">
                    <div style={{ fontWeight: 550 }}>{entry.name}</div>
                    {entry.note && (
                      <div className="muted" style={{ fontSize: 11.5 }}>
                        {entry.note}
                      </div>
                    )}
                  </span>
                  <span className="badge">{entry.license}</span>
                  <a
                    className="btn btn-sm btn-ghost"
                    href={entry.url}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    Nguồn
                  </a>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      <div className="notice" style={{ marginTop: 16 }}>
        Font Be Vietnam Pro được phát hành theo SIL Open Font License 1.1. Bản
        giấy phép đầy đủ:{' '}
        <a
          href="/fonts/OFL.txt"
          target="_blank"
          rel="noreferrer noopener"
          style={{ textDecoration: 'underline' }}
        >
          /fonts/OFL.txt
        </a>
        .
      </div>

      <PageFooter />
    </>
  );
}
