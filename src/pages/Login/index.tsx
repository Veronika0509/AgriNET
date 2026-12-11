import {
  IonButton,
  IonCol,
  IonContent,
  IonImg,
  IonInput,
  IonPage,
  IonRow,
  IonText,
} from '@ionic/react';
import axios from 'axios';
import s from './style.module.css';
import Logo from '../../assets/images/logo.png';
import {useState} from "react";
import { useHistory } from 'react-router-dom';
import type { UserId } from '../../types';
import { createUserId } from '../../types';

interface LoginProps {
  setPage: React.Dispatch<React.SetStateAction<number>>;
  setUserId: React.Dispatch<React.SetStateAction<UserId>>;
}

const Login: React.FC<LoginProps> = (props) => {
  const [usernameInputValue, setUsernameInputValue] = useState('');
  const [passwordInputValue, setPasswordInputValue] = useState('');
  const [message, setMessage] = useState(false);
  const history = useHistory();
  const onFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    axios.get('https://app.agrinet.us/api/auth/try?v=43', {
      params: {
        username: usernameInputValue,
        password: passwordInputValue,
      },
    }).then(response => {
      // Store all user data from the response
      if (response.data) {
        // TEMP debug: which role this login has (ADD UNIT is disabled for "User"). Remove before release.
        console.log(`[Login] user "${usernameInputValue}" (id ${response.data.id}) role: ${response.data.role ?? "(none)"}`);
        // Store individual fields
        if (response.data.role) {
          localStorage.setItem('userRole', response.data.role);
        }
        if (response.data.id) {
          localStorage.setItem('userId', response.data.id.toString());
        }

        // Store the complete user data object as JSON
        localStorage.setItem('userData', JSON.stringify(response.data));
      }

      props.setUserId(createUserId(response.data.id));

      // Check for saved deep link target from before login
      const deepLinkTarget = sessionStorage.getItem('deepLinkTarget');
      if (deepLinkTarget) {
        sessionStorage.removeItem('deepLinkTarget');
        window.location.replace(deepLinkTarget);
      } else {
        props.setPage(0);
        history.replace('/menu');
        // Push extra entry so device back button stays on menu
        setTimeout(() => window.history.pushState(null, '', '/AgriNET/menu'), 100);
      }
    }).catch((error) => {
      console.error('[LOGIN] Login failed:', error);
      setMessage(true)
    })
  };

  return (
    <IonPage>
      <IonContent className={s.contentWrapper}>
        <IonRow class="ion-justify-content-center" className={s.content}>
          <IonCol size="11" sizeMd="6" sizeLg="6" sizeXl="3" className="col">
            <form onSubmit={onFormSubmit}>
              <IonImg className={s.img} src={Logo} alt="logo"/>
              <IonInput
                label="Username"
                labelPlacement="floating"
                required={true}
                errorText="Username is empty"
                onInput={(e: React.FormEvent<HTMLIonInputElement>) => {
                  const inputValue = (e.target as HTMLIonInputElement).value as string;
                  setUsernameInputValue(inputValue)
                }}
              ></IonInput>
              <IonInput
                label="Password"
                labelPlacement="floating"
                type="password"
                required={true}
                errorText="Password is incorrect"
                onInput={(e: React.FormEvent<HTMLIonInputElement>) => {
                  const inputValue = (e.target as HTMLIonInputElement).value as string;
                  setPasswordInputValue(inputValue)
                }}
              ></IonInput>
              {message && <IonText color="danger">Incorrect login or password</IonText>}
              <IonButton expand="full" type="submit" className={`${s.button} ${'ion-margin-top'}`}>
                sign in
              </IonButton>
            </form>
          </IonCol>
        </IonRow>
      </IonContent>
    </IonPage>
  );
};

export default Login;