import { Dialog } from '@/components/ui/Dialog';
import { DownloadIcon } from '@/components/ui/icons';
import { outlineButton, primaryButton, quietButton } from '@/components/ui/buttonStyles';

interface ShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labels: {
    title: string;
    close: string;
    linkAria: string;
    copy: string;
    download: string;
    details: string;
    privacy: string;
    previewAlt: string;
    zalo: string;
    facebook: string;
    x: string;
  };
  url: string;
  imageUrl: string;
  imageName: string;
  facebookUrl: string;
  xUrl: string;
  onCopy: () => void;
  onZalo: () => void;
}

export function ShareDialog(props: ShareDialogProps) {
  const { labels } = props;
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} title={labels.title} closeLabel={labels.close} maxWidth={640}>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 py-5">
        <img src={props.imageUrl} alt={labels.previewAlt} width={1200} height={630} className="h-auto w-full rounded-xl border border-line" />
        <div className="flex gap-2">
          <input
            readOnly
            value={props.url}
            aria-label={labels.linkAria}
            onFocus={(event) => event.currentTarget.select()}
            className="num h-11 min-w-0 flex-1 rounded-lg border border-line-strong px-3 text-[14px] text-text2"
          />
          <button type="button" onClick={props.onCopy} className={primaryButton}>
            {labels.copy}
          </button>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" onClick={props.onZalo} className={quietButton}>
            {labels.zalo}
          </button>
          <a href={props.facebookUrl} target="_blank" rel="noopener noreferrer" className={quietButton}>
            {labels.facebook}
          </a>
          <a href={props.xUrl} target="_blank" rel="noopener noreferrer" className={quietButton}>
            {labels.x}
          </a>
          <a href={props.imageUrl} download={props.imageName} className={outlineButton}>
            <DownloadIcon />
            {labels.download}
          </a>
        </div>
        <p className="m-0 text-[13px] text-muted">{labels.privacy}</p>
      </div>
    </Dialog>
  );
}
