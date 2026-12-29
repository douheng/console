// Modified by PanShu contributors in 2026.
/*
 * This file is part of KubeSphere Console.
 * Copyright (C) 2019 The KubeSphere Console Authors.
 *
 * KubeSphere Console is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * KubeSphere Console is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with KubeSphere Console.  If not, see <https://www.gnu.org/licenses/>.
 */

import React from 'react'
import { getWebsiteUrl } from 'utils'

import styles from './index.scss'

export default function Support() {
  const { reposUrl, sourceUrl } = globals.config
  const { url } = getWebsiteUrl()

  return (
    <div className={styles.layout}>
      <div className={styles.wrapper}>
        <img
          className={styles.logo}
          src="/assets/douheng-logo.svg"
          alt="斗衡 DouHeng"
        />
        <h1>{t('TECHNICAL_SUPPORT')}</h1>
        <p>{t('DOUHENG_SUPPORT_DESC')}</p>
        <div className={styles.links}>
          <a href={url} target="_blank" rel="noopener noreferrer">
            {t('DOCUMENTATION')}
          </a>
          <a href={reposUrl} target="_blank" rel="noopener noreferrer">
            {t('DOUHENG_UPSTREAM')}
          </a>
          {sourceUrl && (
            <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
              {t('DOUHENG_SOURCE')}
            </a>
          )}
        </div>
        <p>{t('DOUHENG_ATTRIBUTION')}</p>
      </div>
    </div>
  )
}
