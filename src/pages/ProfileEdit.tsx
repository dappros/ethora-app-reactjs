import { useRef, useState } from 'react';
import { SubmitHandler, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { actionUpdateUser } from '../actions';
import { ProfilePageUserIcon } from '../components/ProfilePageUserIcon';
import { useTranslation } from '../i18n/useTranslation';
import { useAppStore } from '../store/useAppStore';
import './ProfilePageEdit.scss';
import { DisplayControls } from '../components/DisplayControls';

function base64ToFile(base64String: string, fileName: string) {
  const [metadata, encoded] = base64String.split(',');
  const mimeType = metadata.match(/data:(.*?);base64/)?.[1] || 'image/jpeg';
  const byteString = atob(encoded);
  const arrayBuffer = new ArrayBuffer(byteString.length);
  const uintArray = new Uint8Array(arrayBuffer);
  for (let i = 0; i < byteString.length; i++) {
    uintArray[i] = byteString.charCodeAt(i);
  }
  const blob = new Blob([uintArray], { type: mimeType });
  return new File([blob], fileName, { type: mimeType });
}

type Inputs = {
  firstName: string;
  lastName: string;
  description: string;
};

export default function ProfileEdit() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { register, handleSubmit } = useForm<Inputs>();
  const profileImage_ = useAppStore((s) => s.currentUser?.profileImage);
  const [profileImage, setProfileImage] = useState(
    profileImage_ ? profileImage_ : ''
  );
  const submitBtnRef = useRef<HTMLButtonElement>(null);
  const fName = useAppStore((s) => s.currentUser?.firstName);
  const lName = useAppStore((s) => s.currentUser?.lastName);
  const descr = useAppStore((s) => s.currentUser?.description);

  if (!fName) {
    return null;
  }

  const onSubmit: SubmitHandler<Inputs> = ({
    firstName,
    lastName,
    description,
  }) => {
    const fd = new FormData();
    if (profileImage.startsWith('data:image/')) {
      const file = base64ToFile(profileImage, 'profileImage.jpg');
      fd.append('file', file);
    }

    fd.append('firstName', firstName);
    fd.append('lastName', lastName);
    fd.append('description', description);

    actionUpdateUser(fd)
      .then(({ profileImage }) => {
        setProfileImage(profileImage);
        toast.success(t('profileEdit.toastSuccess'));
        navigate('/app/profile');
      })
      .catch((err) => {
        // Trust & Safety refuses pictures that may break the content policy.
        const refused = err?.response?.data?.code === 'UPLOAD_BLOCKED_SENSITIVE';
        toast.error(t(refused ? 'profileEdit.toastImageRefused' : 'profileEdit.toastError'));
      });
  };

  const onSave = () => {
    if (submitBtnRef.current) {
      submitBtnRef.current.click();
    }
  };

  return (
    <div className="grid grid-rows-[auto,_1fr] gap-4 h-full">
      <div className="md:px-8 flex flex-col justify-between items-stretch md:items-center md:flex-row">
        <div className="flex items-center gap-4">
          <div className="font-varela mb-4 text-[24px] md:mb-0 md:text-[34px] leading-none">
            {t('profileEdit.heading')}
          </div>
          <DisplayControls />
        </div>
      </div>
      <div className="rounded-2xl bg-white px-4 h-full grid grid-rows-[72px,_1fr] overflow-hidden">
        <div className="flex justify-between items-center">
          <button
            className="w-full max-w-[128px] py-2 rounded-xl hover:bg-brand-150 text-brand-500"
            onClick={() => navigate('/app/profile')}
          >
            {t('profileEdit.cancelButton')}
          </button>
          <button
            className="w-full max-w-[128px] py-2 rounded-xl border text-brand-500 hover:bg-brand-150 border-brand-500"
            onClick={onSave}
          >
            {t('profileEdit.saveButton')}
          </button>
        </div>
        <div className="">
          <ProfilePageUserIcon
            firstName={fName}
            lastName={lName as string}
            profileImage={profileImage}
            setProfileImage={setProfileImage}
            editMode
          />
          <div className="flex flex-col items-center mt-8">
            <form
              className="max-w-[768px] w-full"
              onSubmit={handleSubmit(onSubmit)}
              action=""
            >
              <div>
                <div className="text-gray-500 text-[12px] font-sans ms-2">
                  {t('profileEdit.firstNameLabel')}
                </div>
                <input
                  type="text"
                  className="w-full bg-gray-100 rounded-xl px-[12px] py-[16px] placeholder:text-gray-500 outline-none mb-8"
                  placeholder={t('profileEdit.firstNamePlaceholder')}
                  {...register('firstName', { required: true, value: fName })}
                />
              </div>
              <div>
                <div className="text-gray-500 text-[12px] font-sans ms-2">
                  {t('profileEdit.lastNameLabel')}
                </div>
                <input
                  className="w-full bg-gray-100 rounded-xl px-[12px] py-[16px] placeholder:text-gray-500 outline-none mb-8"
                  placeholder={t('profileEdit.lastNamePlaceholder')}
                  type="text"
                  {...register('lastName', { value: lName })}
                />
              </div>

              <div>
                <div className="text-gray-500 text-[12px] font-sans ms-2">
                  {t('profileEdit.aboutLabel')}
                </div>
                <input
                  className="w-full bg-gray-100 rounded-xl px-[12px] py-[16px] placeholder:text-gray-500 outline-none mb-8"
                  placeholder={t('profileEdit.aboutPlaceholder')}
                  type="text"
                  {...register('description', { value: descr })}
                />
              </div>

              <button type="submit" ref={submitBtnRef}></button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
