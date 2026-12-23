import { Language, Phrase } from 'localisation/phrases';
import { getLocalePhrase } from 'localisation/translations';
import { DialogType, RendererVideo } from 'main/types';
import { stopPropagation } from 'renderer/rendererutils';
import { Button } from '../Button/Button';
import { Tooltip } from '../Tooltip/Tooltip';
import { FolderLocked } from 'renderer/icons/FolderLocked';
import { FolderUnlocked } from 'renderer/icons/FolderUnlocked';

type MultiLockButtonProps = {
  language: Language;
  parent: RendererVideo;
  setDialog: (dialog: DialogType) => void;
  setLockDialogVideoTargetId: (id: string | null) => void;
};

const MultiLockButton = (props: MultiLockButtonProps) => {
  const { language, parent, setDialog, setLockDialogVideoTargetId } = props;

  const group = [parent, ...parent.multiPov];

  const locked = group.filter((rv) => rv.isProtected).length;
  const total = group.length;

  const tooltip =
    getLocalePhrase(language, Phrase.OpenLockDialog) + ` (${locked}/${total})`;

  const icon = [parent, ...parent.multiPov].some((rv) => rv.isProtected) ? (
    <FolderLocked size={18} aria-hidden="true" />
  ) : (
    <FolderUnlocked size={18} aria-hidden="true" />
  );

  return (
    <Tooltip content={tooltip}>
      <div>
        <Button
          variant="ghost"
          size="xs"
          aria-label={tooltip}
          onClick={(event) => {
            stopPropagation(event);
            setLockDialogVideoTargetId(parent.uniqueId);
            setDialog(DialogType.LOCK);
          }}
          className="h-7 w-7 p-0 text-foreground-lighter hover:bg-white/10 hover:text-popover-foreground"
        >
          {icon}
        </Button>
      </div>
    </Tooltip>
  );
};

export default MultiLockButton;
