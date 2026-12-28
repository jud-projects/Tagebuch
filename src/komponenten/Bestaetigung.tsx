import { Dialog } from './Dialog';

interface Props {
  titel: string;
  text: string;
  ja: string;
  nein: string;
  onJa: () => void;
  onNein: () => void;
}

export function Bestaetigung({ titel, text, ja, nein, onJa, onNein }: Props) {
  return (
    <Dialog titel={titel} onZu={onNein}>
      <h2>{titel}</h2>
      <p>{text}</p>
      <div className="dialogknoepfe">
        <button className="knopf" onClick={onNein} autoFocus>
          {nein}
        </button>
        <button className="knopf gefahr" onClick={onJa}>
          {ja}
        </button>
      </div>
    </Dialog>
  );
}
